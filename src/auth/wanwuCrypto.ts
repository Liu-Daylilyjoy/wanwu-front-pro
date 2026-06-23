import CryptoJS from "crypto-js";

const DEFAULT_KEY = CryptoJS.enc.Utf8.parse("f5Su3GhNMM1rndyp");
const DEFAULT_IV = CryptoJS.enc.Utf8.parse("sdf4ddfsFD86Vdf2");

export function encrypt(value: string, keyString?: string, ivString?: string) {
  const key =
    keyString && ivString ? CryptoJS.enc.Utf8.parse(keyString) : DEFAULT_KEY;
  const iv =
    keyString && ivString ? CryptoJS.enc.Utf8.parse(ivString) : DEFAULT_IV;
  const source = CryptoJS.enc.Utf8.parse(value);

  return CryptoJS.AES.encrypt(source, key, {
    iv,
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  }).toString();
}

export function urlEncode(value: string) {
  return encodeURIComponent(String(value))
    .replace(/!/g, "%21")
    .replace(/'/g, "%27")
    .replace(/\(/g, "%28")
    .replace(/\)/g, "%29")
    .replace(/\*/g, "%2A")
    .replace(/%20/g, "+");
}

export function urlEncrypt(value: string) {
  return urlEncode(encrypt(value));
}
