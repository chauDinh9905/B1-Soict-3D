async (page) => {
  // Setup/cleanup: cd server; node --env-file-if-exists=.env.test tests/admin-fixture.js setup|cleanup.
  // API :3000 phải dùng .env.test (tour_test/Redis 1), Vite :5173; không chạy song song npm test.
  await page.unrouteAll({behavior:'wait'});
  await page.context().clearCookies();
  const idle = () => page.waitForFunction(() => !document.querySelector('#admin').hasAttribute('aria-busy'));
  const check = (ok, label) => { if (!ok) throw Error(label); };
  const confirm = async () => {
    const response = page.waitForResponse(r => ['POST','DELETE'].includes(r.request().method()));
    await page.locator('#confirmation [value=confirm]').click(); await response; await idle();
  };
  await page.goto('http://localhost:5173/admin/'); await idle();
  await page.locator('#login [name=email]').fill('admin-smoke-session@example.test');
  await page.locator('#login [name=password]').fill('mat-khau-du-dai-123');
  await page.locator('#login button').click(); await idle();
  check(await page.locator('#workspace').isVisible(),'real login failed');
  check((await page.context().cookies()).some(c=>c.name==='sid'&&c.httpOnly),'HttpOnly cookie');
  await page.reload(); await idle();
  check(await page.locator('#workspace').isVisible(),'restore real session');
  await page.getByRole('button',{name:'Thêm POI',exact:true}).click();
  await page.locator('#poi-form [name=id]').fill('b1-admin-smoke');
  await page.locator('#poi-form [name=title]').fill('POI kiểm thử admin');
  await page.getByRole('button',{name:'Lưu POI'}).click(); await idle();
  const card = page.locator('article').filter({has:page.getByRole('heading',{name:'POI kiểm thử admin',exact:true})});
  check(await card.count()===1,'real create POI');
  await card.getByRole('button',{name:'Sửa POI'}).click();
  await page.locator('#poi-form [name=title]').fill('POI kiểm thử đã sửa');
  await page.getByRole('button',{name:'Lưu POI'}).click(); await idle();
  const updated=page.locator('article').filter({has:page.getByRole('heading',{name:'POI kiểm thử đã sửa',exact:true})});
  check(await updated.count()===1,'real update POI');
  await updated.getByRole('button',{name:'Xóa POI'}).click(); await confirm();
  check(await updated.count()===0,'real delete POI');
  await page.locator('[data-tab=reports]').click(); await idle();
  const candidate=page.locator('article').filter({hasText:'Admin smoke moderation'});
  check(await candidate.count()===1,'real report list');
  const id=(await candidate.innerText()).match(/[0-9a-f]{8}-[0-9a-f-]{27}/)[0];
  const report=page.locator('article').filter({hasText:id});
  await report.getByRole('button',{name:'Ẩn',exact:true}).click(); await confirm();
  await page.locator('#content select').selectOption('actioned'); await idle();
  check((await report.innerText()).includes('hidden'),'real hide report');
  await report.getByRole('button',{name:'Hiện lại',exact:true}).click(); await confirm();
  check((await report.innerText()).includes('open'),'real restore report');
  await report.getByRole('button',{name:'Xóa',exact:true}).click(); await confirm();
  check((await report.innerText()).includes('đã xóa'),'real delete content');
  const me=await page.request.get('http://localhost:5173/api/auth/me');
  check(me.status()===200,'real session still valid');
  await page.locator('#logout').click(); await idle();
  check((await page.request.get('http://localhost:5173/api/reports')).status()===401,'real logout');
  return 'PASS real local admin: cookie session/reload, POI CRUD, moderation hide/restore/delete, logout';
}
