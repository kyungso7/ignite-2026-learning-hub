const {chromium}=require('playwright'),assert=require('node:assert/strict');const {createFixture,mountFixture}=require('./browser-fixture.cjs');
(async()=>{
 const f=await createFixture(),browser=await chromium.launch({channel:'chrome',headless:true}),page=await browser.newPage({viewport:{width:1440,height:1000}});await f.db.exec('reset role;set role service_role');
 const rows=[f.videos[0],f.shorts[0]].map(v=>({id:v.id,title_original:v.title,description:'Description '.repeat(300)+' #설명끝검색태그 #UniqueTag2026',hashtags:['설명끝검색태그','UniqueTag2026']}));await f.db.query('select public.ms_library_save_metadata($1)',[JSON.stringify(rows)]);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await mountFixture(page,f);
 for(const view of ['videos','shorts']){
  await page.goto('http://channel-library.test/#'+view);await page.locator('.video-card').first().waitFor();
  for(const query of ['#설명끝검색태그','설명끝검색태그','#uniquetag2026']){await page.locator('#query').fill(query);await page.locator('#query').press('Enter');await page.locator('.video-card h3').waitFor();assert.equal(await page.locator('.video-card').count(),1);}
  await page.locator('[data-hashtag="설명끝검색태그"]').click();assert.equal(await page.locator('#query').inputValue(),'#설명끝검색태그');
  await page.locator('.video-card [data-detail]').first().click();await page.locator('#detailDialog .video-hashtags').waitFor();assert.match(await page.locator('#detailDialog .detail-description').innerText(),/#UniqueTag2026/);await page.keyboard.press('Escape');
 }
 assert.deepEqual(errors,[]);await browser.close();await f.close();console.log('Long-form and Shorts description hashtag search and detail checks passed.');
})().catch(e=>{console.error(e);process.exit(1);});
