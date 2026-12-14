'use client';

import { useState, useEffect, useCallback } from 'react';
import { waitingPoller } from '@/lib/wash.mjs';
import { api } from '@/lib/api';

import WaitingCars from '@/components/worker/WaitingCars';
import ActiveWash from '@/components/worker/ActiveWash';
import WorkerAttendance from '@/components/worker/WorkerAttendance';
import { Loader } from '@/components/shared/Loader';

export default function WorkerPage() {
  const [activeWash, setActiveWash] = useState(null);
  const [waitingCars, setWaitingCars] = useState([]);

  const [isCheckedIn, setIsCheckedIn] = useState(false);
  const [initialAttendance, setInitialAttendance] = useState();
  const [attendanceLoading, setAttendanceLoading] = useState(true);

  const [poll] = useState(waitingPoller);
  const [initialized, setInitialized] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);

  // =========================
  // CHECK ATTENDANCE
  // =========================

  const fetchAttendance = useCallback(async () => {
    try {
      setAttendanceLoading(true);

      const res = await api.get('/attendance/me');

      console.log('WORKER ATTENDANCE:', res);

      const attendance = res?.data?.attendance ?? null;
      setInitialAttendance(attendance);

      const checkedIn =
        !!attendance?.checkIn?.time &&
        !attendance?.checkOut?.time;

      setIsCheckedIn(checkedIn);

      return checkedIn;
    } catch (err) {
      console.error(
        'FAILED TO FETCH ATTENDANCE:',
        err
      );

      setIsCheckedIn(false);

      return false;
    } finally {
      setAttendanceLoading(false);
    }
  }, []);

  // =========================
  // FETCH ACTIVE WASH
  // =========================

  const fetchActiveWash = useCallback(async () => {
    try {
      const res = await api.get('/Orders/my-active-wash');

      console.log('ACTIVE WASH RESPONSE:', res);

      const order = res?.data?.washOrder;

      if (order && order.status === 'washing') {
        setActiveWash(order);
        setLoading(false);
      } else {
        setActiveWash(null);
      }
    } catch (err) {
      console.error('FAILED TO FETCH ACTIVE WASH:', err);
    }
  }, []);

  // =========================
  // FETCH WAITING CARS
  // =========================

  const fetchCars = useCallback(async (current) => {
    try {
      const res = await api.get('/Orders/waiting');

      console.log('WORKER RESPONSE:', res);

      const cars = res?.data?.washOrders || [];

      console.log('WAITING CARS:', cars);

      const waiting = cars.filter(
        (car) => car.status === 'waiting'
      );

      if (current()) setWaitingCars(waiting);
    } catch (err) {
      console.error(
        'FAILED TO FETCH WAITING CARS:',
        err
      );

      // Keep the current UI state if polling temporarily fails.
    } finally {
      if (current()) setLoading(false);
    }
  }, []);

  // =========================
  // INITIAL LOAD
  // =========================

  useEffect(() => {
    let cancelled = false;
    const initializeWorker = async () => {
      const checkedIn = await fetchAttendance();
      if (cancelled) return;
      if (checkedIn) await fetchActiveWash();
      else setLoading(false);
      if (!cancelled) setInitialized(true);
    };
    queueMicrotask(() => { if (!cancelled) initializeWorker(); });
    return () => { cancelled = true; };
  }, [fetchAttendance, fetchActiveWash]);

  useEffect(() => {
    if (!initialized || !isCheckedIn || activeWash || submitting) return;
    return poll(fetchCars);
  }, [initialized, isCheckedIn, activeWash, submitting, poll, fetchCars]);

  // =========================
  // LOADING
  // =========================

  if (loading || attendanceLoading) {
    return (
      <Loader
        text="Checking attendance..."
        className="mt-20"
      />
    );
  }

  // =========================
  // PAGE
  // =========================

  return (
    <div className="min-h-screen">
      <WorkerAttendance
        initialAttendance={initialAttendance}
        onAttendanceChange={(checkedIn) => {
          setIsCheckedIn(checkedIn);

          if (!checkedIn) {
            setWaitingCars([]);
          }
        }}
      />

      {isCheckedIn && (
        <>
          {activeWash ? (
            <ActiveWash
              order={activeWash}
              onFinish={() => setActiveWash(null)}
            />
          ) : (
            <WaitingCars
              cars={waitingCars}
              onSubmitting={setSubmitting}
              onStart={(order) => {
                setActiveWash(order);
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
