async (page) => {
  const assert = (value, label) => { if (!value) throw Error(label); };
  const currentAdmin = {id:'admin-id', email:'admin@example.test', role:'admin', emailVerified:true};
  let user = null, nextUser = {...currentAdmin, role:'user'}, loginStatus = 401, reportStatus = 200, rejectPoi = true;
  const calls = [], actions = [];
  const malicious = '<img src=x onerror="window.pwned=1">';
  const poi = {id:'b1-start', title:malicious, text:malicious, image:null, position:[0,1,2]};
  await page.route('**/api/**', async route => {
    const req = route.request(), path = new URL(req.url()).pathname;
    const body = req.postDataJSON(); calls.push({path, method:req.method(), headers:req.headers()});
    const send = (json, status=200) => route.fulfill({status, ...(status===204?{}:{json})});
    if (path==='/api/auth/me') return send(user?{user}:{error:'Cần đăng nhập'}, user?200:401);
    if (path==='/api/auth/login') { if(loginStatus===200)user={...nextUser}; return send(loginStatus===200?{user}:{error:'Email hoặc mật khẩu không đúng'},loginStatus); }
    if (path==='/api/auth/logout') { user=null; return send(null,204); }
    if (path==='/api/auth/verify-email/resend') return send(null,202);
    if (path==='/api/campus') return send({buildings:['b1']});
    if (path==='/api/buildings/b1') return send({pois:[poi]});
    if (path==='/api/pois' && rejectPoi) return send({error:'Sửa tiêu đề',code:'VALIDATION',fields:[{path:'title',message:'Tiêu đề không hợp lệ'}]},400);
    if (path.startsWith('/api/pois')) return req.method()==='DELETE'?send(null,204):send({poi:{...body,id:body.id||'b1-new'}});
    if (path==='/api/feedback') return send([{id:1,name:malicious,message:malicious,createdAt:'2026-12-09',poiId:null}]);
    if (path==='/api/feedback/1') return send(null,204);
    if (path==='/api/stats') return send([{day:'2026-12-09',count:12}]);
    if (path==='/api/reports/resolve') { actions.push(body.action); return send({closedReports:1}); }
    if (path==='/api/reports') return send(reportStatus===200?{items:[{
      targetType:'luck_wish',targetId:'11111111-1111-4111-8111-111111111111',reports:3,reasons:['spam'],notes:[malicious],lastAt:'2026-12-09',
      content:{status:'hidden',text:malicious},
    }]}:{error:reportStatus===429?'Thử quá nhiều lần':reportStatus===503?'Máy chủ đang bận':'Phiên đã hết hạn',code:reportStatus===403?'FORBIDDEN':'UNAUTHENTICATED'},reportStatus);
    return send({error:'Unknown test route'},404);
  });
  const idle = () => page.waitForFunction(() => !document.querySelector('#admin').hasAttribute('aria-busy'));
  const submitLogin = async () => {
    await page.locator('#login [name=email]').fill('admin@example.test');
    await page.locator('#login [name=password]').fill('test-password-123');
    await page.locator('#login button').click(); await idle();
  };
  const confirm = async () => {
    const response = page.waitForResponse(r => ['POST','DELETE'].includes(r.request().method()));
    await page.locator('#confirmation [value=confirm]').click(); await response; await idle();
  };
  await page.goto('http://localhost:5173/admin?from=route-test');
  assert(new URL(page.url()).pathname === '/admin/', 'admin không dấu / phải vào trang quản trị');
  assert(new URL(page.url()).search === '?from=route-test', 'redirect giữ query string');
  await idle();
  await submitLogin(); assert((await page.locator('#message').innerText()).includes('không đúng'),'login 401');
  loginStatus=200; await submitLogin();
  assert(await page.locator('#workspace').isHidden(),'user không vào admin');
  await page.locator('#logout').click(); await idle();
  nextUser={...currentAdmin,emailVerified:false}; await submitLogin();
  assert(await page.locator('#resend').isVisible(),'admin chưa xác thực');
  await page.locator('#resend').click(); await idle();
  assert((await page.locator('#message').innerText()).includes('Đã yêu cầu'),'resend 202');
  user.emailVerified=true; await page.locator('#refresh').click(); await idle();
  assert(await page.locator('#workspace').isVisible(),'admin verified');
  assert(await page.locator('#content img').count()===0,'POI XSS');
  const readsBefore = calls.filter(c=>c.path==='/api/buildings/b1').length;
  await page.getByRole('button',{name:'Thêm POI',exact:true}).click();
  await page.locator('#poi-form [name=id]').fill('b1-new');
  await page.locator('#poi-form [name=title]').fill('Điểm mới');
  await page.getByRole('button',{name:'Lưu POI'}).click(); await idle();
  assert(await page.locator('[data-field-error=title]').isVisible(),'field validation');
  rejectPoi=false; await page.getByRole('button',{name:'Lưu POI'}).click(); await idle();
  assert((await page.locator('#content').innerText()).includes('Điểm mới'),'create từ response');
  assert(calls.filter(c=>c.path==='/api/buildings/b1').length===readsBefore,'không GET lại sau ghi');
  const newCard=page.locator('article').filter({has:page.getByRole('heading',{name:'Điểm mới',exact:true})});
  await newCard.getByRole('button',{name:'Sửa POI'}).click();
  await page.locator('#poi-form [name=title]').fill('Đã sửa');
  await page.getByRole('button',{name:'Lưu POI'}).click(); await idle();
  const edited=page.locator('article').filter({has:page.getByRole('heading',{name:'Đã sửa',exact:true})});
  await edited.getByRole('button',{name:'Xóa POI'}).click();
  await page.locator('#confirmation [value=cancel]').click();
  assert(await edited.count()===1,'cancel delete');
  await edited.getByRole('button',{name:'Xóa POI'}).click(); await confirm();
  assert(await edited.count()===0,'delete POI');
  await page.locator('[data-tab=feedback]').click(); await idle();
  assert(await page.locator('#content img').count()===0,'feedback XSS');
  await page.getByRole('button',{name:'Xóa góp ý'}).click(); await confirm();
  assert((await page.locator('#view-meta').innerText()).startsWith('0'), 'xóa góp ý cập nhật số đếm');
  assert(await page.locator('.admin-empty').isVisible(), 'xóa góp ý cuối hiện trạng thái rỗng');
  await page.locator('[data-tab=reports]').click(); await idle();
  assert(await page.locator('#content img').count()===0,'report XSS');
  for (const name of ['Ẩn','Hiện lại','Xóa','Bỏ báo cáo']) {
    await page.getByRole('button',{name,exact:true}).click(); await confirm();
  }
  assert(actions.join(',')==='hide,restore,delete,dismiss','4 actions');
  await page.locator('#content select').selectOption('actioned'); await idle();
  await page.locator('[data-tab=stats]').click(); await idle();
  assert((await page.locator('#content').innerText()).includes('12 lượt'),'stats');
  reportStatus=429;
  await page.locator('[data-tab=reports]').click(); await idle();
  assert((await page.locator('#message').innerText()).includes('quá nhiều'),'429 error');
  reportStatus=403;
  await page.locator('[data-tab=reports]').click(); await idle();
  assert(await page.locator('#workspace').isHidden(),'revoked role clears workspace');
  reportStatus=200; user={...currentAdmin}; await page.reload(); await idle();
  reportStatus=503;
  await page.locator('[data-tab=reports]').click(); await idle();
  assert((await page.locator('#message').innerText()).includes('đang bận'),'server error');
  reportStatus=200; await page.reload(); await idle();
  reportStatus=401; user=null;
  await page.locator('[data-tab=reports]').click(); await idle();
  assert(await page.locator('#workspace').isHidden(),'expired session clears workspace');
  user={...currentAdmin}; await page.reload(); await idle();
  assert(await page.locator('#workspace').isVisible(),'restore session');
  await page.setViewportSize({width:390,height:844});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'mobile overflow');
  assert(await page.evaluate(()=>localStorage.length+sessionStorage.length)===0,'không lưu auth storage');
  assert(calls.every(c=>!c.headers.authorization),'không Bearer');
  await page.locator('#logout').click(); await idle();
  assert(await page.locator('#login').isVisible(),'logout');
  return 'PASS admin: auth/verification/roles/session, POI CRUD + cache/validation, feedback XSS/delete, moderation 4 actions/filter, mobile/storage';
}
