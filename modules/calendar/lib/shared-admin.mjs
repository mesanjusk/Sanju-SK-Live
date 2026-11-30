const accountOrigin='https://sanju-sk-live.onrender.com';
const websiteOrigins=new Set(['https://www.sanjusk.in','https://sanjusk.in']);
export const trustedStoreOrigin=origin=>websiteOrigins.has(origin);
const validToken=t=>typeof t==='string'&&t.length<=4096&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(t);
export async function verifyCalendarSession(token,fetcher=fetch){
 if(!validToken(token))return null;
 try{const r=await fetcher(accountOrigin+'/api/calendar-auth/verify',{method:'POST',headers:{Authorization:'Bearer '+token},cache:'no-store',signal:AbortSignal.timeout(12000),redirect:'error'});
 if(!r.ok)return null;const d=await r.json();return d.ok===true&&Number.isFinite(d.expiresAt)&&d.expiresAt>Date.now()?d:null;}catch{return null;}
}
export async function loginCalendarAccount(username,password,fetcher=fetch){
 if(typeof username!=='string'||!username.trim()||username.length>150||typeof password!=='string'||!password||password.length>512)return null;
 const opts={method:'POST',cache:'no-store',signal:AbortSignal.timeout(20000),redirect:'error'};
 const r=await fetcher(accountOrigin+'/api/users/login',{...opts,headers:{'Content-Type':'application/json'},body:JSON.stringify({User_name:username.trim(),Password:password})});
 if(!r.ok)return null;const d=await r.json();if(d.status!=='exist'||d.role!=='admin'||!validToken(d.token))return null;
 const response=await fetcher(accountOrigin+'/api/calendar-auth/issue',{...opts,headers:{Authorization:'Bearer '+d.token,'Content-Type':'application/json'},body:'{}'});
 if(!response.ok)return null;const result=await response.json();
 return validToken(result.token)&&Number.isFinite(result.expiresAt)&&result.expiresAt>Date.now()?result:null;
}
