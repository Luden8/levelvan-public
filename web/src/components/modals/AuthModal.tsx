"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { login, register } from "@/app/auth-actions";
import { forgotPassword } from "@/app/member-actions";
import { Dialog } from "./Dialog";
import { AUTH_EVENT, type AuthMode } from "./open";
import styles from "./AuthModal.module.css";

type State = { mode: AuthMode; next: string };

/** Окно входа, регистрации и восстановления пароля поверх текущей страницы. */
export function AuthModal({ loggedIn }: { loggedIn: boolean }) {
  const [state, setState] = useState<State | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  useEffect(() => {
    const open = (event: Event) => {
      const { mode, next } = (event as CustomEvent<{ mode: AuthMode; next?: string }>).detail;
      setState({ mode, next: next ?? window.location.pathname + window.location.search });
    };
    window.addEventListener(AUTH_EVENT, open);
    return () => window.removeEventListener(AUTH_EVENT, open);
  }, []);

  // ?auth=login&next=… — так закрытые страницы просят войти
  useEffect(() => {
    const mode = params.get("auth");
    if (!loggedIn && (mode === "login" || mode === "register")) setState({ mode, next: params.get("next") ?? pathname });
  }, [params, pathname, loggedIn]);

  useEffect(() => {
    if (loggedIn) setState(null);
  }, [loggedIn]);

  if (!state || loggedIn) return null;

  const close = () => {
    setState(null);
    if (params.has("auth")) router.replace(pathname, { scroll: false });
  };
  const go = (mode: AuthMode) => setState({ ...state, mode });

  return (
    <Dialog label={titles[state.mode]} onClose={close}>
      <div className={styles.body}>
        <button type="button" className={styles.close} aria-label="Закрыть" onClick={close}>
          ✕
        </button>
        <h2>{titles[state.mode]}</h2>
        {state.mode === "login" && <Login next={state.next} go={go} />}
        {state.mode === "register" && <Register next={state.next} go={go} />}
        {state.mode === "reset" && <Reset go={go} />}
      </div>
    </Dialog>
  );
}

const titles: Record<AuthMode, string> = { login: "Войти", register: "Зарегистрироваться", reset: "Восстановить пароль" };

function Field({ label, ...input }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={styles.field}>
      {label}
      <input {...input} />
    </label>
  );
}

function Check({ children, ...input }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={styles.check}>
      <input type="checkbox" {...input} />
      <span>{children}</span>
    </label>
  );
}

function Login({ next, go }: { next: string; go: (mode: AuthMode) => void }) {
  const [state, action, pending] = useActionState(login, { error: "", values: {} });
  return (
    <form action={action}>
      <input type="hidden" name="next" value={next} />
      <Field label="Email" type="email" name="email" required autoComplete="email" defaultValue={state.values.email} />
      <Field label="Пароль" type="password" name="password" required maxLength={128} autoComplete="current-password" />
      <div className={styles.row}>
        <Check name="remember" defaultChecked>
          Запомнить меня
        </Check>
        <button type="button" className={styles.link} onClick={() => go("reset")}>
          Напомнить пароль
        </button>
      </div>
      <p className={styles.error} role="alert">
        {state.error}
      </p>
      <button type="submit" className={styles.submit} disabled={pending}>
        Войти
      </button>
      <p className={styles.switch}>
        Нет аккаунта?{" "}
        <button type="button" className={styles.link} onClick={() => go("register")}>
          Зарегистрируйтесь
        </button>
      </p>
    </form>
  );
}

function Register({ next, go }: { next: string; go: (mode: AuthMode) => void }) {
  const [state, action, pending] = useActionState(register, { error: "", values: {} });
  return (
    <form action={action}>
      <input type="hidden" name="next" value={next} />
      <Field label="Имя и фамилия" name="name" required minLength={2} maxLength={100} autoComplete="name" defaultValue={state.values.name} />
      <Field label="Email" type="email" name="email" required autoComplete="email" defaultValue={state.values.email} />
      <Field label="Телефон" type="tel" name="phone" maxLength={32} autoComplete="tel" placeholder="+7(123)456-78-90" defaultValue={state.values.phone} />
      <Field label="Придумайте пароль" type="password" name="password" required minLength={8} maxLength={128} autoComplete="new-password" />
      <div className={styles.consents}>
        <Check name="subscribe">Хочу получать рассылки. Только важное: истории от лекторов, скидки для подписчиков</Check>
        <Check name="acceptTerms" required>
          Я принимаю{" "}
          <a href="/agreement" target="_blank">
            договор оферты
          </a>
        </Check>
        <Check name="acceptDataProcessing" required>
          Я даю согласие на{" "}
          <a href="/personal-data" target="_blank">
            обработку персональных данных
          </a>
        </Check>
      </div>
      <p className={styles.error} role="alert">
        {state.error}
      </p>
      <button type="submit" className={styles.submit} disabled={pending}>
        Зарегистрироваться
      </button>
      <p className={styles.switch}>
        Есть аккаунт?{" "}
        <button type="button" className={styles.link} onClick={() => go("login")}>
          Войдите
        </button>
      </p>
    </form>
  );
}

function Reset({ go }: { go: (mode: AuthMode) => void }) {
  const [answer, setAnswer] = useState("");
  const [pending, setPending] = useState(false);
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        setPending(true);
        setAnswer(await forgotPassword(String(new FormData(event.currentTarget).get("email"))));
        setPending(false);
      }}
    >
      <Field label="Email" type="email" name="email" required autoComplete="email" />
      <p className={styles.hint} role="status">
        {answer || "Мы вышлем инструкцию по замене пароля на указанный email"}
      </p>
      <button type="submit" className={styles.submit} disabled={pending}>
        Отправить
      </button>
      <p className={styles.switch}>
        Вспомнили пароль?{" "}
        <button type="button" className={styles.link} onClick={() => go("login")}>
          Войдите
        </button>
      </p>
    </form>
  );
}
