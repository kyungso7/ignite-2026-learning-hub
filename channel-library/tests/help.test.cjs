const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
test('every library navigation route has a guide entry and existing capabilities are covered',async()=>{
 const {HELP_MENU,HELP_FEATURES,HELP_UPDATED}=await import('../src/help.js'),html=fs.readFileSync('index.html','utf8'),views=[...html.matchAll(/data-view="([a-z]+)"/g)].map(m=>m[1]).filter(v=>v!=='help');assert.deepEqual(new Set(HELP_MENU.map(m=>m.view)),new Set(views));assert.equal(new Set(HELP_MENU.map(m=>m.view)).size,HELP_MENU.length);assert.match(HELP_UPDATED,/^\d{4}-\d{2}-\d{2}$/);
 for(const feature of ['search','bilingual','hashtags','languages','recommendations','player','korean-playback','auth','favorites','notes','completed','requests','moderation','admin-role','daily-update','loading'])assert.ok(HELP_FEATURES.includes(feature),feature);
 const source=fs.readFileSync('src/app.js','utf8');assert.match(source,/import\('\.\/help\.js/);assert.doesNotMatch(source,/^import .*from '\.\/help\.js/m);assert.match(fs.readFileSync('AGENTS.md','utf8'),/every user-facing feature/);
});
test('numbered illustrations are bounded, versioned, lightweight and present in source/build',async()=>{
 const {HELP_SCREENS}=await import('../src/help-images.js');for(const image of Object.values(HELP_SCREENS)){assert.match(image.src,/^\.\/assets\/help\/[a-z]+-[a-f0-9]{12}\.jpg$/);assert.equal(image.pins.length,3);assert.ok(image.width>0&&image.height>0);assert.ok(image.alt.length>10);for(const p of image.pins){assert.ok(p.x>=0&&p.x<=100);assert.ok(p.y>=0&&p.y<=100);}const original=fs.readFileSync(image.src);assert.ok(original.length<200000);assert.equal(original[0],255);assert.deepEqual(original,fs.readFileSync('dist/'+image.src.slice(2)));}
});
