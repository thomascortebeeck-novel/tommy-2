import { initializeApp } from 'firebase-admin/app';

initializeApp();

export { getSession, submitScore } from './submitScore';
