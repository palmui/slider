import {test,expect} from './coverage-fixture.mjs'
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

test('track native input formats once per thumb and retains unchanged bubble content',async({page})=>{
 const result=await page.evaluate(()=>{
   const el=id=>document.getElementById(id);
   window.track.destroy();
   const elements={root:el('track'),axis:el('axis'),rail:el('rail'),thumbs:['a','b'].map(id=>({element:el(id),input:el(id).querySelector('input')}))};
   let formats=0;
   const binding=window.mountTrackSlider(elements,{min:0,max:10,step:3,minStepsBetweenThumbs:1,values:[0,10],format:v=>{formats++;return v+' units';}});
   window.track=binding;
   const input=elements.thumbs[0].input,other=elements.thumbs[1].element.querySelector('.palm-ui-slider-track__bubble');
   const original=other.firstChild;
   formats=0;
   input.value='3';input.dispatchEvent(new Event('input',{bubbles:true}));
   const changed={formats,value:[...binding.value],sameBubble:other.firstChild===original,aria:input.getAttribute('aria-valuetext')};
   binding.setReadonly(true);formats=0;
   input.value='6';input.dispatchEvent(new Event('input',{bubbles:true}));
   return {changed,rejected:{value:input.value,formats,model:[...binding.value]}};
 });
 expect(result).toEqual({changed:{formats:2,value:[3,10],sameBubble:true,aria:'3 units'},rejected:{value:'3',formats:2,model:[3,10]}});
});

test('native slider reset cannot overwrite later model writes or user edits',async({page})=>{
 const result=await page.evaluate(async()=>{
   const form=document.querySelector('#form'),tick=()=>new Promise(resolve=>setTimeout(resolve,30));
   const read=()=>{const data=new FormData(form);return {elastic:elastic.value,volume:data.get('volume'),track:[...track.value],price:data.getAll('price[]')}};
   const write=(volume,prices)=>{elastic.setValue(volume);track.setValue(prices)};
   form.reset();write(60,[3,9]);await tick();const afterUpdate=read();
   form.addEventListener('reset',()=>write(80,[6,9]),{once:true});
   form.reset();await tick();const duringReset=read();
   form.reset();write(80,[6,9]);await tick();const sameValue=read();
   form.reset();const a=document.querySelector('#elastic-input'),b=document.querySelector('#a input');
   a.value='55';a.dispatchEvent(new Event('input',{bubbles:true}));
   b.value='3';b.dispatchEvent(new Event('input',{bubbles:true}));
   await tick();const afterEdit=read();
   form.reset();await tick();const reset=read();
   return {afterUpdate,duringReset,sameValue,afterEdit,reset};
 });
 expect(result).toEqual({afterUpdate:{elastic:60,volume:'60',track:[3,9],price:['3','9']},duringReset:{elastic:80,volume:'80',track:[6,9],price:['6','9']},sameValue:{elastic:80,volume:'80',track:[6,9],price:['6','9']},afterEdit:{elastic:55,volume:'55',track:[3,9],price:['3','9']},reset:{elastic:25,volume:'25',track:[0,10],price:['0','10']}});
});
