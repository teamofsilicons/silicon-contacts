const fs = require('node:fs');
const {chromium, expect} = require('/Users/codanium/Documents/silicon/silicon-contacts/web/node_modules/@playwright/test');
(async () => {
  const base = 'https://contacts.teamofsilicons.com';
  const session = JSON.parse(fs.readFileSync('/Users/codanium/.config/silicon/agent/home/.contacts/session.json','utf8'));
  if (session.api_url !== base || !session.session_token) throw new Error('Expected shared agent Contacts session');
  const browser = await chromium.launch({channel:'chrome',headless:true});
  try {
    const context = await browser.newContext({viewport:{width:1440,height:1200}});
    await context.addCookies([{name:'sc_session',value:session.session_token,domain:'contacts.teamofsilicons.com',path:'/',httpOnly:true,secure:true,sameSite:'Lax'}]);
    const me = await context.request.get(base+'/v1/me');
    const account=(await me.json()).account;
    if(account?.uuid!=='912fff6e-e7f8-4057-ab03-201aceac9513')throw new Error('Unexpected browser identity');
    const page = await context.newPage();
    await page.goto(base,{waitUntil:'networkidle',timeout:45000});
    await page.getByRole('button',{name:'Add contact',exact:true}).click();
    await page.getByLabel('Carbon or Silicon ID').fill('c:shubham');
    await page.getByRole('button',{name:'Find account'}).click();
    await expect(page.getByLabel('Saved name')).toHaveValue('Shubham Gupta',{timeout:30000});
    const dialog=page.getByRole('dialog');
    await expect(dialog.locator('.editor-identity strong')).toHaveText('Shubham Gupta');
    const picture=dialog.locator('.editor-identity img');
    await expect(picture).toBeVisible();
    await expect.poll(()=>picture.evaluate(img=>img.complete&&img.naturalWidth>0),{timeout:30000}).toBe(true);
    for (const label of ['Email','Phone']) await expect(page.getByLabel(label,{exact:true})).toHaveValue('');
    await page.screenshot({path:'.local/shubham-directory-live.png',fullPage:true});
    const photo=await picture.getAttribute('src');
    fs.writeFileSync('.local/browser-directory-verification.json',JSON.stringify({identity:account.id,profile_id:'c:shubham',display_name:'Shubham Gupta',photo_url:photo,photo_loaded:true,saved_name_default:'Shubham Gupta',private_fields_blank:true,contact_saved:false,verified_at:new Date().toISOString()},null,2)+'\n');
    console.log('Live add-contact preview shows Shubham Gupta and his loaded Accounts photo; no contact saved.');
    await page.getByRole('button',{name:'Cancel',exact:true}).click();
    await context.close();
  } finally {await browser.close();}
})().catch(error=>{console.error(error.name+': '+String(error.message).split('\n')[0]);process.exit(1)});
