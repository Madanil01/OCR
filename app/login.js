'use client';
import { useActionState } from 'react';
import { login } from './actions';

export default function Login() {
  const [error, action, pending] = useActionState(login, '');
  return (
    <form action={action} className="login">
      <h1>Scan invoice non-PO</h1>
      <label>Password<input name="password" type="password" autoComplete="current-password" required autoFocus /></label>
      {error && <div className="bad" role="alert">{error}</div>}
      <button disabled={pending}>{pending ? 'Memeriksa…' : 'Masuk'}</button>
    </form>
  );
}
