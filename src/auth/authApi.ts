import type { Captcha, LoginInput, WanwuLoginData } from "./authTypes";
import { setLoginData } from "./authStore";
import { urlEncrypt } from "./wanwuCrypto";

type FetchLike = typeof fetch;

export const PLATFORM_API_BASE =
  import.meta.env.VITE_WANWU_PLATFORM_API_BASE_URL || "/user/api/v1";

function readMessage(payload: unknown, fallback: string) {
  if (!payload || typeof payload !== "object") return fallback;

  const data = payload as Record<string, unknown>;
  if (typeof data.msg === "string") return data.msg;
  if (typeof data.message === "string") return data.message;
  return fallback;
}

export async function getCaptcha({
  fetchImpl = globalThis.fetch,
  baseUrl = PLATFORM_API_BASE,
}: {
  fetchImpl?: FetchLike;
  baseUrl?: string;
} = {}): Promise<Captcha> {
  const response = await fetchImpl(`${baseUrl}/base/captcha`);
  const payload = await response.json();
  if (!response.ok || Number(payload.code) !== 0) {
    throw new Error(readMessage(payload, `获取验证码失败：HTTP ${response.status}`));
  }

  const b64 = String(payload.data?.b64 || "");
  return {
    key: String(payload.data?.key || ""),
    imageSrc: b64.startsWith("data:") ? b64 : `data:image/png;base64,${b64}`,
  };
}

export async function login(
  input: LoginInput,
  {
    fetchImpl = globalThis.fetch,
    baseUrl = PLATFORM_API_BASE,
  }: {
    fetchImpl?: FetchLike;
    baseUrl?: string;
  } = {},
): Promise<WanwuLoginData> {
  const response = await fetchImpl(`${baseUrl}/base/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: input.username,
      password: urlEncrypt(input.password),
      key: input.captchaKey,
      code: input.captchaCode,
    }),
  });
  const payload = await response.json();
  if (!response.ok || Number(payload.code) !== 0) {
    throw new Error(readMessage(payload, `登录失败：HTTP ${response.status}`));
  }

  setLoginData(payload.data);
  return payload.data;
}
