import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyCDJiOhr7n77TxZdJS7korc89Eb7DB1yCU",
  authDomain: "group-5305.firebaseapp.com",
  projectId: "group-5305",
  storageBucket: "group-5305.firebasestorage.app",
  messagingSenderId: "1053330953593",
  appId: "1:1053330953593:web:0476ed5fec79e52ca5cba8"
};

export const isFirebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

const app = isFirebaseConfigured ? initializeApp(firebaseConfig) : null;
export const db = app ? getFirestore(app) : null;