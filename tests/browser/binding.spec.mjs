import {test,expect} from '@playwright/test'
test.beforeEach(async({page})=>{await page.goto('/tests/browser/fixture.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true')})
test('elastic range handles keyboard, click, readonly and native form reset',async({page})=>{
  const input=page.getByRole('slider',{name:'Volume'}),root=page.locator('#elastic')
  await expect(input).toHaveValue('25');await input.focus();await page.keyboard.press('ArrowRight');await expect(input).toHaveValue('30')
  const rect=await root.boundingBox();await page.mouse.click(rect.x+rect.width*.8,rect.y+rect.height/2);await expect(input).toHaveValue('80')
  await page.evaluate(()=>elastic.setReadonly(true));await input.focus();await page.keyboard.press('ArrowLeft');await expect(input).toHaveValue('80')
  await page.getByRole('button',{name:'Reset'}).click();await expect(input).toHaveValue('25')
  expect(await page.evaluate(()=>commits)).toEqual([30,80])
  await page.evaluate(()=>{elastic.setReadonly(false);elastic.destroy();elastic.destroy()});await page.mouse.click(rect.x+rect.width*.5,rect.y+rect.height/2)
  await expect(input).toHaveValue('25')
})
test('track enforces the grid and gap, exposes ARIA bounds and submits actual values',async({page})=>{
  const min=page.getByRole('slider',{name:'Minimum'}),max=page.getByRole('slider',{name:'Maximum'})
  await expect(min).toHaveValue('0');await expect(max).toHaveValue('10');await expect(min).toHaveAttribute('aria-valuemax','6')
  await min.focus();await page.keyboard.press('End');await expect(min).toHaveValue('6')
  await max.focus();await page.keyboard.press('Home');await expect(max).toHaveValue('9')
  expect(await page.evaluate(()=>new FormData(document.getElementById('form')).getAll('price[]'))).toEqual(['6','9'])
  await page.evaluate(()=>track.setValue([0,10]));await expect(max).toHaveValue('10')
  await page.evaluate(()=>track.setDisabled(true));await expect(min).toBeDisabled()
  await page.evaluate(()=>track.setDisabled(false));await min.focus();await page.keyboard.press('ArrowRight');await expect(min).toHaveValue('3')
  await page.getByRole('button',{name:'Reset'}).click();await expect(min).toHaveValue('0');await expect(max).toHaveValue('10')
  expect(await page.evaluate(()=>commits)).toEqual([[6,10],[6,9],[3,10]])
})

test('native slider respects disabled fieldsets and discards stale commits after authoritative updates',async({page})=>{
  const root=page.locator('#elastic'),input=page.getByRole('slider',{name:'Volume'})
  const rect=await root.boundingBox()
  await page.evaluate(()=>{
    const fieldset=document.createElement('fieldset')
    const root=document.getElementById('elastic')
    root.before(fieldset);fieldset.append(root);fieldset.disabled=true
  })
  const locked=await root.boundingBox()
  await page.mouse.click(locked.x+locked.width*.8,locked.y+locked.height/2)
  await expect(input).toHaveValue('25')
  await page.evaluate(()=>{document.querySelector('fieldset').disabled=false;window.reconcile=true})
  await input.focus();await page.keyboard.press('ArrowRight')
  await expect(input).toHaveValue('25');expect(await page.evaluate(()=>commits)).toEqual([])
  const live=await root.boundingBox()
  await page.mouse.click(live.x+live.width*.8,live.y+live.height/2)
  await expect(input).toHaveValue('25');expect(await page.evaluate(()=>commits)).toEqual([])
})

test('sliders reject duplicate bindings and release ownership after mount failure',async({page})=>{
 const result=await page.evaluate(()=>{
   const root=document.getElementById('elastic'),input=document.getElementById('elastic-input');
   let duplicate=false,failed=false,trackDuplicate=false;
   try{window.mountElasticSlider(root,input)}catch{duplicate=true}
   const elements={root:document.getElementById('track'),axis:document.getElementById('axis'),rail:document.getElementById('rail'),thumbs:['a','b'].map(id=>({element:document.getElementById(id),input:document.getElementById(id).querySelector('input')}))};
   try{window.mountTrackSlider(elements)}catch{trackDuplicate=true}
   window.elastic.destroy();
   try{window.mountElasticSlider(root,input,{format(){throw Error('format')}})}catch{failed=true}
   window.elastic=window.mountElasticSlider(root,input,{value:25,step:5,onCommit:v=>window.commits.push(v)});
   return {duplicate,failed,trackDuplicate};
 });
 expect(result).toEqual({duplicate:true,failed:true,trackDuplicate:true});
 const input=page.getByRole('slider',{name:'Volume'});await input.focus();await input.press('ArrowRight');await expect(input).toHaveValue('30');
 expect(await page.evaluate(()=>window.commits)).toEqual([30]);
});
