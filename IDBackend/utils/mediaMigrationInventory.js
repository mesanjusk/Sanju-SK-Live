import {createHash} from 'node:crypto';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export function binaryBytes(value) {
  if (Buffer.isBuffer(value)) return value;
  if (value?._bsontype === 'Binary' && typeof value.value === 'function') return Buffer.from(value.value());
  if (value instanceof Uint8Array) return Buffer.from(value);
  return null;
}
export function logoBytes(value) {
  if (typeof value !== 'string' || value.length > 700000) return null;
  const match = /^data:image\/(?:png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) return null;
  const bytes = Buffer.from(match[1], 'base64');
  return bytes.length ? bytes : null;
}
export function classifyUrl(value, cloudName) {
  if (!value || typeof value !== 'string') return 'missing';
  if (value.startsWith('data:')) return 'inline';
  if (value.startsWith('/') && !value.startsWith('//')) return 'static';
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' || u.username || u.password) return 'unsupported';
    if (u.hostname !== 'res.cloudinary.com') return 'external';
    const [account, kind, delivery] = u.pathname.split('/').filter(Boolean);
    if (!account || !['image','video','raw'].includes(kind) || !['upload','private','authenticated'].includes(delivery)) return 'unsupported';
    if (account !== cloudName) return 'otherCloudinary';
    return delivery === 'upload' ? 'currentCloudinaryPublic' : 'currentCloudinaryProtected';
  } catch { return 'unsupported'; }
}
export function inventoryCounter(){
  const counts={records:0,files:0,bytes:0,duplicatesWithinScope:0,invalid:0};
  const seen=new Set();
  return {
    counts,
    add(value,scope='default',decode=binaryBytes){
      if(value==null||value==='')return;
      const bytes=decode(value);
      if(!bytes?.length){counts.invalid++;return;}
      counts.files++;counts.bytes+=bytes.length;
      const key=scope+':'+sha256(bytes);
      if(seen.has(key))counts.duplicatesWithinScope++;else seen.add(key);
    }
  };
}
export function assertDatabaseName(uri,expected,MongoClient){
  if(!uri)throw Error('Explicit database URI required.');
  if(new MongoClient(uri).options.dbName!==expected)throw Error('Selected URI must explicitly name the intended database.');
}
