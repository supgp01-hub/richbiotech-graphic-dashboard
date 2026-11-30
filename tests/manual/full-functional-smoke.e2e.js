const { chromium }=require('playwright');
const assert=require('assert');
const fs=require('fs'),path=require('path');
const {installSecureAuthMock}=require('./secure-auth-mock');

(async()=>{
  const targetUrl=process.argv[2]||'http://127.0.0.1:8014/index.html?v=fix243-functional';
  const screenshotPath=process.argv[3]||'';
  const browser=await chromium.launch({headless:true,channel:process.env.RB_TEST_BROWSER_CHANNEL||'chrome'});
  const context=await browser.newContext();
  const origin=new URL(targetUrl);assert.ok(['127.0.0.1','localhost'].includes(origin.hostname),'Run mocked smoke tests against localhost only');
  const root=path.resolve(__dirname,'../..');
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin.origin)return route.abort();
    const file=path.resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return route.fulfill({status:404,body:'Not found'});
    return route.fulfill({path:file});
  });
  await installSecureAuthMock(context,{role:'sup',name:'View'});
  await context.addInitScript(()=>{
    localStorage.setItem('rb_theme','dark');
  });
  await context.route(/docs\.google\.com\/spreadsheets/,route=>route.fulfill({status:200,contentType:'text/csv; charset=utf-8',body:'ชื่อเพจ,สินค้า,สถานะ,พนักงาน,Facebook ID\nเพจทดสอบ,Liv CARE,ใช้งาน,MOS,10001'}));
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error'&&!/Failed to load resource/.test(message.text()))errors.push(message.text());});
  await page.goto(targetUrl,{waitUntil:'commit',timeout:60000});
  await page.waitForSelector('#sidebar',{timeout:90000});
  for(let i=0;i<180;i++){
    if(await page.evaluate(()=>typeof window._icInit==='function'&&window._rbUser&&window._rbUser.role==='sup'))break;
    await page.waitForTimeout(500);
    if(i===179){console.error('runtime diagnostic',await page.evaluate(()=>({user:window._rbUser||null,secure:!!window.__RB_SECURE_AUTH__,health:!!window.rbSystemHealth,gate:document.getElementById('rb-auth-status')&&document.getElementById('rb-auth-status').innerText})),errors);throw new Error('page runtime did not become ready');}
  }
  const themeDiagnostic=await page.evaluate(()=>({theme:document.documentElement.getAttribute('data-theme'),bodyStyle:document.body.getAttribute('style'),themeCss:!!document.getElementById('rb-dark-theme-deep-teal-v1'),background:getComputedStyle(document.body).backgroundColor}));
  assert.strictEqual(themeDiagnostic.background,'rgb(2, 7, 8)',`Deep Teal page background must be active: ${JSON.stringify(themeDiagnostic)}`);
  await page.locator('#rb-sync-chip').click();
  await page.waitForSelector('#rb-health-overlay.is-open',{timeout:5000});
  assert.match(await page.locator('#rb-health-overlay').innerText(),/สถานะระบบออนไลน์/,'online status chip must open the health panel');
  await context.route(/firebaseio\.com\/auth_users\.json/,route=>route.fulfill({json:{jam:{name:'JAM',active:true},dom:{name:'DOM',active:true}}}));
  await page.getByRole('button',{name:'สถานะซิงก์ทั้งทีม',exact:true}).click();
  await page.getByText('DOM',{exact:true}).waitFor();
  assert.match(await page.locator('dialog[open]').last().innerText(),/ยังไม่มีรายงานจากเครื่อง/,'missing devices must not be marked synced');
  await page.getByRole('button',{name:'ปิดสถานะทีม',exact:true}).click();
  await page.locator('#rb-health-overlay [data-rb-health-close]').click();

  const sidebarCases=[
    ['Home','#tab-overview'],
    ['Product brand','#tab-brands'],
    ['Graphic','#tab-team'],
    ['ตารางวันหยุด','#tab-schedule'],
    ['Social Media','#tab-channels']
  ];
  for(const [label,target] of sidebarCases){
    await page.locator('#sidebar button').filter({hasText:label}).click();
    await page.locator(target).waitFor({state:'visible'});
    if(target==='#tab-schedule'){const quota=await page.evaluate(()=>({staff:LV_EMPS.map(e=>({id:e.id,group:e.group,max:e.max})),rows:[...document.querySelectorAll('#lv-sum-inner .lv-srow')].filter(e=>e.textContent.includes('วันหยุดรอบ')).map(e=>e.textContent)}));assert(quota.staff.length>0&&quota.staff.every(e=>e.max===(e.group==='ao'?4:6)));assert.equal(quota.staff.filter(e=>e.id==='top').length,1);assert.equal(quota.rows.length,quota.staff.length);assert.equal(quota.rows.filter(text=>/\/4$/.test(text.trim())).length,3);assert.equal(quota.rows.filter(text=>/\/6$/.test(text.trim())).length,quota.staff.length-3);}
  }

  await page.locator('#sidebar button').filter({hasText:'Graphic'}).click();
  await page.waitForSelector('#tab-team.active');
  const graphicCases=[
    ['ทีมงาน','team'],['สั่งงาน','order'],['รวมลิงก์','links'],['ค่าคอมมิชชั่น','commission'],
    ['ยอดหักออดิต','audit'],['Facebook Pages','fblist'],['List Facebook','listfb'],['บัตรประชาชน','idcard']
  ];
  for(const [label,key] of graphicCases){
    const button=page.locator('.gsnav-btn').filter({hasText:label});
    await button.click();
    await page.waitForTimeout(180);
    assert.match(await button.getAttribute('class'),/gsnav-active/,`${label} tab must become active`);
    assert.strictEqual(await page.locator(`.gsp[data-sub="${key}"]`).isVisible(),true,`${label} panel must be visible`);
    if(key==='commission'){
      await page.waitForSelector('.gsp[data-sub="commission"] .rb-commission-app .cc-shell',{timeout:10000});
      assert.strictEqual(await page.locator('.gsp[data-sub="commission"] .gsp-empty').count(),0,'Commission placeholder must be replaced by the real app');
      assert.ok(await page.locator('.gsp[data-sub="commission"] .cc-stat').count()>=4,'Supervisor commission summary cards must be rendered');
      await page.locator('[data-cc-view]').selectOption('staff:team');
      await page.waitForSelector('[data-cc-team-card="BALL"]',{timeout:5000});
      assert.ok(await page.locator('[data-cc-team-card]').count()>=7,'Staff view must render every employee card');
      await page.locator('[data-cc-view]').selectOption('supervisor');
    }
  }

  await page.locator('.gsnav-btn').filter({hasText:'สั่งงาน'}).click();
  await page.locator('.ord-tab-btn').filter({hasText:'ทีมงาน'}).click();
  assert.strictEqual(await page.locator('.ord-tab-btn').filter({hasText:'ทีมงาน'}).evaluate(el=>el.style.fontWeight),'700','Active order tab must remain visibly selected');
  await page.locator('#ord-add-btn').click();
  const brief = page.locator('#om-brief');
  await brief.fill('Draft before clicking outside');
  await page.mouse.click(2, 2);
  assert.equal(await page.locator('#rb-order-modal').isVisible(), true);
  assert.equal(await brief.inputValue(), 'Draft before clicking outside');
  await page.locator('#om-prod').selectOption({label:'Wild HorseX'});
  assert.strictEqual(await page.locator('#om-prod').inputValue(),'Wild HorseX');
  assert.strictEqual(await page.locator('#om-primary-btn').isEnabled(),true,'Supervisor order button must be enabled');
  await page.evaluate(()=>window.closeOM(true));
  assert.equal(await page.locator('#rb-order-modal').isVisible(),true,'background close calls cannot dismiss the card');
  await page.evaluate(()=>window.closeOM());
  assert.equal(await page.locator('#rb-order-modal').isVisible(),true,'only the close button dismisses the card');
  await page.getByRole('button',{name:'ปิด'}).last().click();
  assert.equal(await page.locator('#rb-order-modal').isVisible(),false);
  await page.waitForTimeout(100);
  if(screenshotPath)await page.screenshot({path:screenshotPath,fullPage:false});

  assert.deepStrictEqual(errors,[],`browser errors: ${errors.join(' | ')}`);
  console.log('full functional smoke: all clickable navigation passed');
  await browser.close();
})().catch(error=>{console.error(error);process.exit(1);});
