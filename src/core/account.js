import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, onAuthStateChanged, GoogleAuthProvider, EmailAuthProvider, signInWithPopup, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, reauthenticateWithPopup, reauthenticateWithCredential, deleteUser, signOut } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, doc, runTransaction, deleteDoc, serverTimestamp } from 'firebase/firestore/lite';
import { clean, merge, same } from './progress.js';

// Public identifiers of the Firebase project, not secrets: firestore.rules decides who may read what.
const CONFIG = { apiKey: 'AIzaSyBuAjC9zu5wlWzhQD4lKgNtdIBpASIeBvg', authDomain: 'kestrel-strike.firebaseapp.com', projectId: 'kestrel-strike', storageBucket: 'kestrel-strike.firebasestorage.app', messagingSenderId: '920718699801', appId: '1:920718699801:web:e07b7f7e0bca416eca2988' };
const SAY = {
  'auth/invalid-credential': 'That email and password do not match.', 'auth/wrong-password': 'That email and password do not match.', 'auth/user-not-found': 'That email and password do not match.', 'auth/invalid-email': 'That does not look like an email address.', 'auth/missing-email': 'Type your email address first.', 'auth/missing-password': 'Type your password.', 'auth/email-already-in-use': 'There is already an account with this email. Sign in instead.', 'auth/weak-password': 'Choose a longer password: at least 6 characters.', 'auth/password-does-not-meet-requirements': 'Choose a stronger password.',
  'auth/popup-blocked': 'The browser blocked the Google window. Allow pop-ups for this page, or use an email and password.', 'auth/popup-closed-by-user': 'The Google window was closed before you signed in.', 'auth/cancelled-popup-request': 'The Google window was closed before you signed in.', 'auth/network-request-failed': 'No connection. Check the internet and try again.', 'auth/too-many-requests': 'Too many tries. Wait a few minutes, or reset your password.', 'auth/user-disabled': 'This account has been switched off.', 'auth/user-mismatch': 'That is a different account.',
  'auth/configuration-not-found': 'Sign-in is not switched on yet. You can keep playing as a guest.', 'auth/operation-not-allowed': 'This way of signing in is not switched on yet.', 'auth/unauthorized-domain': 'Google sign-in is not allowed on this address yet.', 'auth/operation-not-supported-in-this-environment': 'Google sign-in needs the online version of the game.', 'auth/web-storage-unsupported': 'This browser blocks saved sign-ins. Try a normal window instead of a private one.',
};
export const explain = (e) => SAY[e?.code] || 'That did not work. Try again in a moment.';

/** Optional sign-in. Local play never waits for it: progress is kept on the device first and copied online after. */
export class Account {
  /** store: { get(): progress, set(progress), owner, stash(uid), unstash(uid), wipe(), keep(uid), refresh() } */
  constructor(store, onChange) {
    this.store = store; this.onChange = onChange; this.user = null; this.state = 'idle'; this.dirty = false; this.timer = 0;
    const app = initializeApp(CONFIG); this.auth = getAuth(app); this.db = getFirestore(app);
    if (location.hostname === '127.0.0.1' && location.hash.includes('emulator')) { connectAuthEmulator(this.auth, 'http://127.0.0.1:9099', { disableWarnings: true }); connectFirestoreEmulator(this.db, '127.0.0.1', 8085); } // tests only
    onAuthStateChanged(this.auth, (u) => this.changed(u));
    addEventListener('online', () => this.user && this.sync()); document.addEventListener('visibilitychange', () => { if (document.hidden) this.flush(); });
  }
  get ref() { return doc(this.db, 'players', this.user.uid); }
  get google() { return this.user?.providerData.some((p) => p.providerId === 'google.com'); }

  changed(u) {
    this.user = u; const S = this.store; if (!u) { S.reload(); this.set('idle'); return; } // signed out here or in another tab
    if (S.owner !== u.uid) { if (S.owner) { S.stash(S.owner); S.wipe(); } S.unstash(u.uid); S.keep(u.uid); } // guest progress joins the account; another player's never does
    this.dirty = true; this.sync();
  }
  set(s) { this.state = s; this.onChange(); }

  /** Something worth keeping happened. Big moments go up at once, small ones in batches. */
  touch(now = false) { if (!this.user) return; this.dirty = true; if (now) { this.sync(); return; } if (!this.timer) this.timer = setTimeout(() => this.sync(), 20000); }
  flush() { if (this.user && this.dirty) return this.sync(); }
  /** Read, merge and write as one step, so two devices playing at once cannot undo each other. */
  sync() {
    clearTimeout(this.timer); this.timer = 0; if (this.busy) { this.again = true; return this.busy; } const id = this.user?.uid; if (!id) return Promise.resolve(false); this.dirty = false; this.set('saving');
    return (this.busy = (async () => {
      let ok = false; try {
        if (navigator.onLine === false) throw new Error('offline'); const ref = this.ref, work = runTransaction(this.db, async (t) => { const d = await t.get(ref); let far = null; if (d.exists()) try { far = JSON.parse(d.data().save); } catch { /* unreadable: replaced by what this device has */ } const m = merge(this.store.get(), far); if (!far || !same(m, far)) t.set(ref, { save: JSON.stringify(m), updated: serverTimestamp() }); return m; }, { maxAttempts: 3 }), all = await Promise.race([work, new Promise((_, no) => setTimeout(() => no(new Error('timed out')), 7000))]); // a late success is harmless: merging twice changes nothing
        if (this.user?.uid === id && this.store.owner === id) { this.store.set(merge(this.store.get(), all)); ok = true; }
      } catch (e) { console.warn('Online save failed:', e?.code || e); this.dirty = true; }
      this.busy = null; if (this.user?.uid === id) { this.set(ok ? 'saved' : 'offline'); if (!ok && !this.timer) this.timer = setTimeout(() => this.sync(), 45000); } if (this.again) { this.again = false; return this.sync(); } return ok;
    })());
  }

  withGoogle() { const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return signInWithPopup(this.auth, p); }
  signIn(email, pass) { return signInWithEmailAndPassword(this.auth, email.trim(), pass); }
  create(email, pass) { return createUserWithEmailAndPassword(this.auth, email.trim(), pass); }
  reset(email) { return sendPasswordResetEmail(this.auth, email.trim()); }
  /** Resolves false, still signed in, when the latest progress could not be put online first. */
  async leave(anyway = false) {
    let ok = await this.sync(); if (ok && this.dirty) ok = await this.sync(); if (!ok && !anyway) return false;
    clearTimeout(this.timer); this.timer = 0; const S = this.store, id = this.user.uid; if (!ok) S.stash(id); S.wipe(); await signOut(this.auth); return true; // unsent progress waits on this device for the same player
  }
  /** Removes the online copy and the login. What is on this device stays, as guest progress. */
  async remove(pass) {
    const u = this.user; if (this.google) await reauthenticateWithPopup(u, new GoogleAuthProvider()); else await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, pass));
    clearTimeout(this.timer); await this.busy; await deleteDoc(this.ref); this.store.keep(undefined); await deleteUser(u);
  }
}
export { clean, merge, same };
