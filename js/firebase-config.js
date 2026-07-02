import { initializeApp } from "https://www.gstatic.com/firebasejs/12.10.0/firebase-app.js";
import { getDatabase }    from "https://www.gstatic.com/firebasejs/12.10.0/firebase-database.js";

const firebaseConfig = {
  apiKey:            "AIzaSyA6IYplP22g3zP4ceaC_ZX-cuyee-g1CUE",
  authDomain:        "ubar-8bea5.firebaseapp.com",
  databaseURL:       "https://ubar-8bea5-default-rtdb.europe-west1.firebasedatabase.app",
  projectId:         "ubar-8bea5",
  storageBucket:     "ubar-8bea5.firebasestorage.app",
  messagingSenderId: "772166906689",
  appId:             "1:772166906689:web:7bbdc0cb189727d10167c0",
};

const app = initializeApp(firebaseConfig);
export const db = getDatabase(app);
