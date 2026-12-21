import { useState, type FormEvent } from "react";
import { useAuth } from "../hooks/useAuth";
import { Brand } from "../manager/common";
import { message } from "../manager/store";
export function AuthPage() {
  const { signUp, signIn } = useAuth();
  const [create, toggle] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setInfo("");
    setError("");
    const data = new FormData(e.currentTarget);
    const email = String(data.get("email")).trim(),
      password = String(data.get("password"));
    try {
      if (create) {
        await signUp(email, password, String(data.get("name")));
        setInfo("Check your email to confirm your account, then sign in.");
        toggle(false);
      } else await signIn(email, password);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="center">
      <form className="panel auth" onSubmit={submit}>
        <Brand />
        <h1>{create ? "Create an account" : "Sign in"}</h1>
        {create && (
          <label>
            Full name
            <input name="name" autoComplete="name" required />
          </label>
        )}
        <label>
          Email
          <input name="email" type="email" required autoComplete="email" />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            required
            autoComplete={create ? "new-password" : "current-password"}
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {info && <p role="status">{info}</p>}
        <button disabled={busy} className="primary">
          {busy ? "Please wait…" : create ? "Create account" : "Sign in"}
        </button>
        <button
          type="button"
          className="link"
          onClick={() => {
            toggle(!create);
            setError("");
            setInfo("");
          }}
        >
          {create ? "Already registered? Sign in" : "Create an account"}
        </button>
      </form>
    </main>
  );
}
