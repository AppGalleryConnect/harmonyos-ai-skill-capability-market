// Redact rendered copies only. Keep independently hashed source snapshots intact.
const sensitive = /(\b(?:keyPassword|storePassword|password|passwd|account(?:Name|Id)?|phoneNumber|mobileNumber|inputValue|verificationCode|accessToken|refreshToken|idToken|authCode|privateKey|storeFile|certpath|keyAlias|profilePath|secretKey)\b|账号|手机号|验证码|密码|输入内容)((?:""|["']|&quot;|&#39;)?\s*[:=：]\s*)(?:\[已隐藏\]|""[^"\r\n]*""|"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|&quot;.*?&quot;|&#39;.*?&#39;|[^\s,;，。<>{}\]]+)/giu;

export function redact(value) {
  return String(value).replace(sensitive,(_,name,separator,offset,text)=>{
    const raw=text.slice(offset+name.length+separator.length,offset+name.length+separator.length+6);
    const quote=['""','"',"'",'&quot;','&#39;'].find(q=>raw.startsWith(q)) ?? '';
    return name+separator+quote+'[已隐藏]'+quote;
  }).replace(/(?<![\w.-])(?:\+?86[- ]?)?1[3-9]\d{9}(?![\w.-])/g,'[手机号已隐藏]');
}

export function shareable(value) {
  const copy=redact(value);
  if (copy!==redact(copy) || /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/.test(copy))
    throw new Error('交付副本仍含敏感信息，已阻止写出');
  return copy;
}
