export interface WanwuOrganization {
  id: string;
  name?: string;
  orgName?: string;
}

export interface WanwuLoginData {
  uid?: string;
  username?: string;
  nickname?: string;
  token: string;
  expiresAt: number;
  expireIn?: string;
  orgs?: WanwuOrganization[];
  orgPermission?: unknown;
  language?: string;
  isUpdatePassword?: boolean;
}

export interface AuthState {
  token: string;
  expiresAt: number;
  orgId: string;
  clientId: string;
  user: WanwuLoginData | null;
}

export interface Captcha {
  key: string;
  imageSrc: string;
}

export interface LoginInput {
  username: string;
  password: string;
  captchaKey: string;
  captchaCode: string;
}
