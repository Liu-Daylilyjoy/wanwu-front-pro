import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useState,
} from "react";

import { getCaptcha as defaultGetCaptcha, login as defaultLogin } from "./authApi";
import type { Captcha, LoginInput, WanwuLoginData } from "./authTypes";
import {
  selectOrganization,
  setLoginData,
  useAuthStore,
} from "./authStore";

interface AuthGateProps {
  children: ReactNode;
  getCaptcha?: typeof defaultGetCaptcha;
  login?: (input: LoginInput) => Promise<WanwuLoginData>;
}

export function AuthGate({
  children,
  getCaptcha = defaultGetCaptcha,
  login = defaultLogin,
}: AuthGateProps) {
  const { token, orgId, user } = useAuthStore();
  const [captcha, setCaptcha] = useState<Captcha | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [captchaCode, setCaptchaCode] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (token) return;

    let isActive = true;
    getCaptcha()
      .then((nextCaptcha) => {
        if (isActive) setCaptcha(nextCaptcha);
      })
      .catch((captchaError) => {
        if (!isActive) return;
        setError(
          captchaError instanceof Error ? captchaError.message : "获取验证码失败",
        );
      });

    return () => {
      isActive = false;
    };
  }, [getCaptcha, token]);

  if (token && orgId) return <>{children}</>;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!captcha) return;

    setError("");
    setIsSubmitting(true);
    try {
      const loginData = await login({
        username,
        password,
        captchaKey: captcha.key,
        captchaCode,
      });
      setLoginData(loginData);
      if (loginData.orgs?.length === 1) {
        selectOrganization(loginData.orgs[0].id);
      }
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : "登录失败");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (token && !orgId && user?.orgs?.length) {
    return (
      <main className="auth-page">
        <section className="auth-card">
          <h1>选择组织</h1>
          <p className="auth-copy">请选择本次使用的组织上下文。</p>
          <div className="org-list">
            {user.orgs.map((org) => (
              <button
                key={org.id}
                type="button"
                onClick={() => selectOrganization(org.id)}
              >
                {org.name || org.orgName || org.id}
              </button>
            ))}
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="auth-page">
      <form className="auth-card" onSubmit={handleSubmit}>
        <h1>登录万悟平台</h1>
        <label>
          <span>用户名</span>
          <input
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
        </label>
        <label>
          <span>密码</span>
          <input
            autoComplete="current-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <label>
          <span>验证码</span>
          <input
            value={captchaCode}
            onChange={(event) => setCaptchaCode(event.target.value)}
          />
        </label>
        {captcha && (
          <img className="captcha-image" alt="验证码" src={captcha.imageSrc} />
        )}
        {error && (
          <p className="auth-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={isSubmitting || !captcha}>
          {isSubmitting ? "登录中" : "登录"}
        </button>
      </form>
    </main>
  );
}
