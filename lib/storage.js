import { customerKey } from './booking.mjs';

export const storage = {
  get: (key) => {
    if (typeof window === 'undefined') return null;
    try {
      const item = window.localStorage.getItem(customerKey(key));
      return item ? JSON.parse(item) : null;
    } catch (error) {
      console.warn('Error reading from localStorage', error);
      return null;
    }
  },
  set: (key, value) => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(customerKey(key), JSON.stringify(value));
    } catch (error) {
      console.warn('Error setting localStorage', error);
    }
  },
  remove: (key) => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.removeItem(customerKey(key));
    } catch (error) {
      console.warn('Error removing from localStorage', error);
    }
  }
};
