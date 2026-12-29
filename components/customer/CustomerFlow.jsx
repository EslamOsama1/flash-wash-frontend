'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { customerKey } from '@/lib/booking.mjs';
import { storage } from '@/lib/storage';
import { api } from '@/lib/api';
import CustomerForm from './CustomerForm';
import PackageSelection from './PackageSelection';
import OrderSummary from './OrderSummary';
import PaymentUpload from './PaymentUpload';
import OrderStatus from './OrderStatus';
import { Loader } from '@/components/shared/Loader';
import OrderReview from './OrderReview';
import Rating from './Rating';

const STEPS = {
  INFO: 'INFO',
  PACKAGES: 'PACKAGES',
  SUMMARY: 'SUMMARY',
  PAYMENT: 'PAYMENT',
  REVIEW: 'REVIEW',
  STATUS: 'STATUS',
  RATING: 'RATING',
};

import { orderStep as getOrderStep, allowedStep, totalFor, applyPrices,
  paymentVersion, pendingKey, createOnce, checkoutLock } from '@/lib/checkout.mjs';

export default function CustomerFlow() {
  const [currentStep, setCurrentStep] = useState(STEPS.INFO);
  const [customerData, setCustomerData] = useState(null);
  const [selectedPackage, setSelectedPackage] = useState(null);
  const [selectedAddons, setSelectedAddons] = useState([]);
  const [order, setOrder] = useState(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const [restoreError, setRestoreError] = useState('');
  const changedQuote = useRef(false);
  const submitting = useRef(false);
  const historyId = useRef('');

  const navigate = step => {
    window.history.pushState({ checkout: historyId.current, step }, '', window.location.href);
    setCurrentStep(step);
  };

  useEffect(() => {
    if (isInitializing || restoreError) return;
    if (!historyId.current) {
      historyId.current = crypto.getRandomValues(new Uint32Array(4)).join('-');
      window.history.replaceState({ checkout: historyId.current, step: currentStep }, '', window.location.href);
    }
    const onPop = (event) => {
      if (submitting.current && !order && event.state?.checkout === historyId.current &&
          event.state.step !== STEPS.PAYMENT) {
        window.history.forward();
        return;
      }
      if (submitting.current || order || storage.get('activeOrderId') || storage.get(pendingKey)) {
        window.history.replaceState({ checkout: historyId.current, step: currentStep }, '', window.location.href);
        if (!order && !submitting.current) {
          setIsInitializing(true);
          setRestoreAttempt(value => value + 1);
        }
        return;
      }
      const step = event.state?.checkout === historyId.current ? event.state.step : 'INFO';
      setCurrentStep(allowedStep(step, customerData, selectedPackage));
    };
    const preventExit = event => {
      if (!submitting.current) return;
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('beforeunload', preventExit);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('beforeunload', preventExit);
    };
  }, [isInitializing, restoreError, currentStep, order, customerData, selectedPackage]);

  useEffect(() => {
    const sync = event => {
      if (event.key === customerKey('activeOrderId') && event.newValue && !submitting.current) {
        setIsInitializing(true);
        setRestoreAttempt(value => value + 1);
      }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  useEffect(() => {
    let active = true;
    const restore = () => {
      const saved = storage.get('customerData');

      if (saved) {
        setCustomerData(saved);
      }

      const activeOrderId = storage.get('activeOrderId');
      // A reload can happen between persisting the ID and clearing the retry record.
      if (activeOrderId && storage.get(pendingKey)) storage.remove(pendingKey);
      if (!activeOrderId && storage.get(pendingKey)) {
        setRestoreError('');
        checkoutLock(async () => {
          if (!active || storage.get('activeOrderId') || !storage.get(pendingKey)) return;
          await createOnce(storage, api.post);
        }).then(() => {
          if (active) setRestoreAttempt(value => value + 1);
        }).catch(error => {
          if (!active) return;
          if (!storage.get(pendingKey)) {
            alert(error.data?.code === 'PRICE_CHANGED' ? 'تغير السعر، يرجى مراجعة الطلب' : error.message);
            setCurrentStep(STEPS.INFO);
          } else {
            setRestoreError('تعذر التحقق من الطلب. يرجى إعادة المحاولة');
          }
          setIsInitializing(false);
        });
        return;
      }

      if (!activeOrderId) {
        setIsInitializing(false);
        return;
      }

      setRestoreError('');
      api.get(`/Orders/${activeOrderId}`)
        .then((response) => {
          const fetchedOrder = response?.data?.washOrder;
          const nextStep = fetchedOrder && getOrderStep(fetchedOrder);

          if (
            !fetchedOrder?._id ||
            String(fetchedOrder._id) !== String(activeOrderId) ||
            !nextStep ||
            (nextStep === STEPS.PAYMENT &&
              (typeof fetchedOrder.package !== 'object' ||
                !fetchedOrder.package ||
                !Array.isArray(fetchedOrder.addOns)))
          ) {
            throw new Error('The saved order could not be verified.');
          }

          if (!active) return;

          const restoredCustomer = {
            customerName: fetchedOrder.customerName,
            phone: fetchedOrder.phone,
            car: fetchedOrder.car,
            plateNumber: fetchedOrder.plateNumber,
            helper: fetchedOrder.helper?._id || fetchedOrder.helper || '',
          };

          setCustomerData(restoredCustomer);
          storage.set('customerData', restoredCustomer);
          setOrder(fetchedOrder);

          setSelectedPackage(fetchedOrder.package && typeof fetchedOrder.package === 'object'
            ? { ...fetchedOrder.package, price: fetchedOrder.packagePrice }
            : null);
          setSelectedAddons(Array.isArray(fetchedOrder.addOns)
            ? fetchedOrder.addOns.map((addon, index) => ({
              ...addon,
              ...fetchedOrder.addOnSnapshots?.[index],
            }))
            : []);
          setCurrentStep(nextStep);
        })
        .catch((err) => {
          if (!active) return;
          console.error('FAILED TO RESTORE ORDER:', err);
          if (err.status === 404 && err.message === 'Wash order not found') {
            storage.remove('activeOrderId');
            setOrder(null);
            setCurrentStep(STEPS.INFO);
          } else {
            setRestoreError('Unable to verify your existing order. Please retry before creating another order.');
          }
        })
        .finally(() => {
          if (active) setIsInitializing(false);
        });
    };
    // Skip a discarded mount before starting any restore request.
    queueMicrotask(() => { if (active) restore(); });
    return () => {
      active = false;
    };
  }, [restoreAttempt]);

  const retryRestore = () => {
    setIsInitializing(true);
    setRestoreAttempt((attempt) => attempt + 1);
  };

  const handleInfoSubmit = (data) => {
    if (storage.get('activeOrderId') || storage.get(pendingKey)) {
      retryRestore();
      return;
    }
    setCustomerData(data);
    storage.set('customerData', data);
    navigate(STEPS.PACKAGES);
  };

  const handlePackageSubmit = (pkg, addons) => {
    setSelectedPackage(pkg);
    setSelectedAddons(addons);
    navigate(STEPS.SUMMARY);
  };

  const draftTotal = totalFor(selectedPackage, selectedAddons);
  const submitPayment = async formData => {
    if (submitting.current) throw new Error('الطلب قيد التنفيذ');
    if (!order && changedQuote.current) {
      if (!window.confirm('هل تؤكد إجمالي الطلب الجديد ' + draftTotal + ' جنيه؟')) {
        throw new Error('يرجى تأكيد السعر الجديد');
      }
      changedQuote.current = false;
    }
    submitting.current = true;
    let target = order;
    try {
      if (!target) {
        target = await checkoutLock(() => createOnce(storage, api.post, {
          customer: customerData, pkg: selectedPackage, addons: selectedAddons,
        }));
        setOrder(target);
        if (target.totalPrice !== draftTotal || getOrderStep(target) !== STEPS.PAYMENT) {
          throw new Error('يرجى مراجعة الطلب قبل الدفع');
        }
      }
      const response = await api.post('/Orders/' + target._id + '/payment', formData);
      const updated = response?.data?.washOrder;
      if (!updated?._id) throw new Error('تعذر تأكيد الدفع');
      return updated;
    } catch (error) {
      submitting.current = false;
      if (!target && error.data?.code === 'PRICE_CHANGED') {
        changedQuote.current = true;
        const [pkg, addons] = applyPrices(selectedPackage, selectedAddons, error.data);
        setSelectedPackage(pkg);
        setSelectedAddons(addons);
        alert('تغير إجمالي الطلب إلى ' + error.data.totalPrice + ' جنيه. يرجى مراجعة السعر وتأكيد الطلب من جديد.');
        // Require a new confirmation, even if the customer uses browser Forward.
        window.history.back();
      } else if (!target && (storage.get(pendingKey) || storage.get('activeOrderId'))) {
        retryRestore();
      } else if (target && (!error.status || error.status >= 500)) {
        // Payment may have succeeded despite a lost response. Check before retrying.
        retryRestore();
      }
      throw error;
    }
  };

  const handlePaymentComplete = (updatedOrder) => {
    submitting.current = false;
    console.log('NEEDS ATTENTION:', updatedOrder?.needsAttention);
    console.log('ORDER ID:', updatedOrder?._id || updatedOrder?.id);

    setOrder(updatedOrder);

    const orderNeedsReview =
      updatedOrder?.needsAttention === true;

    if (orderNeedsReview) {
      setCurrentStep(STEPS.REVIEW);
      return;
    }

    setCurrentStep(STEPS.STATUS);
  };

  const handleOrderCompleted = useCallback((completedOrder) => {
    const activeOrderId = storage.get('activeOrderId');
    if (!activeOrderId || String(activeOrderId) !== String(completedOrder?._id || completedOrder?.id)) {
      return;
    }

    console.log('ORDER COMPLETED:', completedOrder);

    setOrder(completedOrder);
    setCurrentStep(STEPS.STATUS);
  }, []);

  const handleNewOrder = () => {
    // Keep customer information unchanged.
    // Clear the previous order and package selections only.
    storage.remove('activeOrderId');
    storage.remove('activeOrderCancellation');
    storage.remove(pendingKey);

    setOrder(null);
    setSelectedPackage(null);
    setSelectedAddons([]);

    // Return directly to package selection.
    historyId.current = crypto.getRandomValues(new Uint32Array(4)).join('-');
    window.history.replaceState({ checkout: historyId.current, step: STEPS.INFO }, '', window.location.href);
    navigate(STEPS.PACKAGES);
  };

  if (isInitializing) {
    return (
      <div className="p-12" >
        <Loader text="Loading..." />
      </div >
    );
  }

  if (restoreError) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl bg-white p-8 text-center shadow-sm">
        <p role="alert" className="mb-5 text-red-600">{restoreError}</p>
        <button type="button" onClick={retryRestore} className="rounded-xl bg-blue-600 px-5 py-3 font-semibold text-white">
          Retry loading order
        </button>
      </div>
    );
  }

  return (
    <div className="w-full" >
      {currentStep === STEPS.INFO && (
        <CustomerForm
          initialData={customerData}
          onDraft={setCustomerData}
          onSubmit={handleInfoSubmit}
        />
      )
      }

      {
        currentStep === STEPS.PACKAGES && (
          <PackageSelection
            onBack={() => window.history.back()}
            onPackageChange={setSelectedPackage}
            onAddonsChange={setSelectedAddons}
            onSelect={handlePackageSubmit}
            initialPackage={selectedPackage}
            initialAddons={selectedAddons}
          />
        )
      }

      {
        currentStep === STEPS.SUMMARY && (
          <OrderSummary
            customerData={customerData}
            pkg={selectedPackage}
            addons={selectedAddons}
            totalPrice={draftTotal}
            onBack={() => window.history.back()}
            onConfirm={() => navigate(STEPS.PAYMENT)}
          />
        )
      }

      {
        currentStep === STEPS.PAYMENT && (
          <PaymentUpload
            key={paymentVersion(selectedPackage, selectedAddons, order?.totalPrice ?? draftTotal)}
            total={order?.totalPrice ?? draftTotal}
            submitPayment={submitPayment}
            onComplete={handlePaymentComplete}
            onBack={order ? null : () => window.history.back()}
          />
        )
      }

      {
        currentStep === STEPS.STATUS && (
          <OrderStatus
            orderId={order?._id || order?.id}
            initialOrder={order}
            onNewOrder={handleNewOrder}
            onCompleted={handleOrderCompleted}
          />
        )
      }

      {
        currentStep === STEPS.REVIEW && (
          <OrderReview
            orderId={order?._id || order?.id}
            initialOrder={order}
            onApproved={(updatedOrder) => {
              setOrder(updatedOrder);
              setCurrentStep(STEPS.STATUS);
            }}
            onRejected={(updatedOrder) => {
              setOrder(updatedOrder);
              setCurrentStep(STEPS.STATUS);
            }}
          />
        )
      }

      {
        currentStep === STEPS.RATING && (
          <Rating
            orderId={order?._id || order?.id}
            onComplete={(updatedOrder) => {
              setOrder(updatedOrder || order);
              setCurrentStep(STEPS.STATUS);
            }}
          />
        )
      }
    </div >
  );
}
