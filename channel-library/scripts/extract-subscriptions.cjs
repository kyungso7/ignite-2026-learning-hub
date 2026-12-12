const fs = require('node:fs');
const path = require('node:path');
const source = process.argv[2] || 'tmp/youtube-subscriptions.mhtml';
const raw = fs.readFileSync(source, 'utf8');
const part = raw.split(/Content-Location: https:\/\/www.youtube.com\/feed\/channels\r?\n\r?\n/)[1].split(/\r?\n------MultipartBoundary/)[0];
const qp = part.replace(/=\r?\n/g, '');
const bytes = [];
for (let i=0;i<qp.length;i++) {
 if(qp[i]==='=' && /^[\da-f]{2}$/i.test(qp.slice(i+1,i+3))){bytes.push(parseInt(qp.slice(i+1,i+3),16));i+=2;}
 else bytes.push(qp.charCodeAt(i));
}
const html=Buffer.from(bytes).toString('utf8');
const decode=s=>s.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/\s+/g,' ').trim();
const channels=[];
for(const match of html.matchAll(/<ytd-channel-renderer\b[\s\S]*?<\/ytd-channel-renderer>/g)){
 const block=match[0];
 const handle=block.match(/href="https:\/\/www.youtube.com\/(#[^"]+|@[^"/?]+)"/)?.[1] || block.match(/href="\/(@[^"/?]+)"/)?.[1];
 const name=block.match(/<yt-formatted-string[^>]*id="text"[^>]*>([\s\S]*?)<\/yt-formatted-string>/)?.[1];
 const description=block.match(/<yt-formatted-string[^>]*id="description"[^>]*>([\s\S]*?)<\/yt-formatted-string>/)?.[1] || '';
 const subscribers=decode(block).match(/구독자\s*([\d.,]+[만천]?명)/)?.[1] || '';
 if(handle && name) channels.push({handle:decodeURIComponent(handle),name:decode(name),description:decode(description),subscribers:decode(subscribers),url:'https://www.youtube.com/'+handle,source:'youtube-subscriptions',captured_at:'2026-12-12'});
}
fs.mkdirSync(path.join(__dirname,'../data'),{recursive:true});
fs.writeFileSync(path.join(__dirname,'../data/subscriptions.json'),JSON.stringify(channels,null,2));
console.log(JSON.stringify({count:channels.length,sample:channels.slice(0,3),tail:channels.slice(-4)},null,2));
