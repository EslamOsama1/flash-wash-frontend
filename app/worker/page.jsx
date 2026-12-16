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
  const [loadError, setLoadError] = useState('');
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

      const attendance = res?.data?.attendance ?? null;
      setInitialAttendance(attendance);

      const checkedIn =
        !!attendance?.checkIn?.time &&
        !attendance?.checkOut?.time;

      setIsCheckedIn(checkedIn);

      return checkedIn;
    } catch {
      setLoadError('Unable to load attendance.');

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
      const res = await api.get('/Orders/my-active-wash', { cache: 'no-store' });

      const order = res?.data?.washOrder;

      if (order !== null && order?.status !== 'washing') throw new Error();
      setActiveWash(order);
      return order;
    } catch {
      setLoadError('Unable to verify active washes.');
    }
  }, []);

  // =========================
  // FETCH WAITING CARS
  // =========================

  const fetchCars = useCallback(async (current) => {
    try {
      const res = await api.get('/Orders/waiting');

      const cars = res?.data?.washOrders || [];

      const waiting = cars.filter(
        (car) => car.status === 'waiting'
      );

      if (current()) setWaitingCars(waiting);
    } catch {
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
      const [checkedIn, order] = await Promise.all([fetchAttendance(), fetchActiveWash()]);
      if (cancelled) return;
      if (order || !checkedIn) setLoading(false);
      setInitialized(true);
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

  if (loadError) {
    return (
      <div role="alert" className="mt-12 text-center">
        <p>{loadError} Check your connection and try again.</p>
        <button className="mt-4 rounded-lg bg-slate-900 px-5 py-3 text-white"
          onClick={() => window.location.reload()}>Retry</button>
      </div>
    );
  }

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

      {activeWash ? (
        <ActiveWash
          key={activeWash._id}
          order={activeWash}
          onFinish={fetchActiveWash}
        />
      ) : isCheckedIn && (
        <WaitingCars
          cars={waitingCars}
          onSubmitting={setSubmitting}
          onStart={setActiveWash}
        />
      )}
    </div>
  );
}
