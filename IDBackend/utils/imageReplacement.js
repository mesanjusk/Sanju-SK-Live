// Plan image-only changes before uploading. Never accept arbitrary replacement URLs.
export function planImageReplacement({current,expected,mode,slot,count}){
 if(!Array.isArray(current)||!Array.isArray(expected)||expected.length>4||expected.some(x=>typeof x!=='string'))throw Error('Invalid image list.');
 if(JSON.stringify(current)!==JSON.stringify(expected)){const e=Error('Product images changed. Refresh and try again.');e.status=409;throw e;}
 if(!Number.isInteger(count)||count<1||count>4)throw Error('Choose 1–4 replacement images.');
 if(mode==='all')return urls=>[...urls];
 if(mode==='slot'&&count===1&&Number.isInteger(slot)&&slot>=0&&slot<current.length)return urls=>current.map((url,i)=>i===slot?urls[0]:url);
 throw Error('Choose a valid image to replace.');
}
export function isSupportedImage(buffer){
 if(!Buffer.isBuffer(buffer)||buffer.length<12)return false;
 return (buffer[0]===0xff&&buffer[1]===0xd8&&buffer[2]===0xff)||
 buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||
 (buffer.toString('ascii',0,4)==='RIFF'&&buffer.toString('ascii',8,12)==='WEBP');
}
