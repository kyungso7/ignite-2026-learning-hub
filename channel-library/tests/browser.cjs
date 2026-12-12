const {chromium}=require('playwright');const assert=require('node:assert/strict');const fs=require('node:fs');
(async()=>{
 fs.mkdirSync('test-results',{recursive:true});
 const browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage({viewport:{width:1440,height:1050}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 let fixture;if(!process.env.TEST_URL){const {createFixture,mountFixture}=require('./browser-fixture.cjs');fixture=await createFixture();await mountFixture(page,fixture);}
 await page.goto(process.env.TEST_URL||'http://channel-library.test/',{waitUntil:'domcontentloaded'});await page.locator('.channel-card').first().waitFor();
 assert.equal(await page.locator('.channel-card').count(),24);await page.screenshot({path:'test-results/desktop.png',fullPage:true});
 await page.locator('[data-topic="Copilot"]').click();await page.locator('#language').selectOption('ko');assert.ok(await page.locator('.channel-card').count()>0);
 await page.locator('#query').fill('매일매일');await page.locator('#searchForm').evaluate(f=>f.requestSubmit());assert.equal(await page.locator('.channel-card').count(),1);
 await page.locator('.save-button').click();await page.getByRole('link',{name:/내 라이브러리/}).click();assert.equal(await page.locator('.channel-card').count(),1);await page.reload();await page.locator('.channel-card').first().waitFor();assert.equal(await page.locator('.channel-card').count(),1);
 await page.locator('[data-detail]').first().click();await page.locator('#channelVideos').click();assert.ok((await page.locator('#channelFilter').inputValue()).includes('bemypilot'));
 await page.locator('.video-card [data-detail]').first().click();await page.locator('#itemNotes').fill('팀즈 실습 영상 메모');await page.locator('#saveNotes').click();await page.locator('#detailComplete').click();await page.locator('#detailSave').click();await page.locator('[data-close="detailDialog"]').click();
 await page.getByRole('link',{name:/내 라이브러리/}).click();await page.locator('[data-mode="videos"]').click();assert.equal(await page.locator('.video-card').count(),1);await page.locator('.video-card [data-detail]').first().click();assert.equal(await page.locator('#itemNotes').inputValue(),'팀즈 실습 영상 메모');assert.equal(await page.locator('#detailComplete').getAttribute('aria-pressed'),'true');
 await page.locator('#playVideo').click();assert.match(await page.locator('iframe').getAttribute('src'),/^https:\/\/www.youtube-nocookie.com\/embed\/[\w-]{11}/);await page.locator('[data-close="detailDialog"]').click();assert.equal(await page.locator('iframe').count(),0);
 await page.getByRole('link',{name:'채널 파인더',exact:true}).click();await page.locator('#query').fill('zzzz_nonexistent');await page.locator('#searchForm').evaluate(f=>f.requestSubmit());await page.getByText('검색 결과가 없습니다.').waitFor();await page.locator('[data-empty-reset]').click();
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:'test-results/mobile.png',fullPage:true});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.locator('#accountButton').click();await page.locator('#accountDialog').waitFor({state:'visible'});await page.keyboard.press('Escape');assert.equal(await page.locator('#accountDialog').getAttribute('open'),null);
 assert.deepEqual(errors,[]);await browser.close();if(fixture)await fixture.close();console.log('Browser checks passed: search, filters, save persistence, channel videos, notes, completion, player cleanup, empty state, mobile, account dialog.');
})().catch(e=>{console.error(e);process.exit(1);});
