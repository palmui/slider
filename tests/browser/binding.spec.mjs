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


test('elastic drag publishes intermediate values, clamps overshoot and commits once on release',async({page})=>{
  const root=page.locator('#elastic'),input=page.getByRole('slider',{name:'Volume'});
  const rect=await root.boundingBox();expect(rect).not.toBeNull();
  const x=rect.x+rect.width*.25,y=rect.y+rect.height/2;
  await page.mouse.move(x,y);await page.mouse.down();
  await expect(root).toHaveAttribute('data-pressed','');
  await page.mouse.move(x+rect.width*.35,y);
  await expect(input).toHaveValue('60');
  expect(await page.evaluate(()=>window.inputs)).toEqual([60]);
  expect(await page.evaluate(()=>window.commits)).toEqual([]);
  await page.mouse.move(x+rect.width,y);
  await expect(input).toHaveValue('100');
  expect(await root.evaluate(el=>parseFloat(el.style.getPropertyValue('--palm-slider-stretch')))).toBeGreaterThan(0);
  expect(await page.evaluate(()=>window.commits)).toEqual([]);
  await page.mouse.up();
  await expect(root).not.toHaveAttribute('data-pressed','');
  expect(await root.evaluate(el=>el.style.getPropertyValue('--palm-slider-stretch'))).toBe('0px');
  expect(await page.evaluate(()=>({inputs,commits,value:elastic.value}))).toEqual({inputs:[60,100],commits:[100],value:100});
});

test('elastic perpendicular motion and a disabled binding cancel the gesture without a stale commit',async({page})=>{
  const root=page.locator('#elastic'),input=page.getByRole('slider',{name:'Volume'});
  const rect=await root.boundingBox();expect(rect).not.toBeNull();
  const x=rect.x+rect.width*.25,y=rect.y+rect.height/2;
  await page.mouse.move(x,y);await page.mouse.down();
  await page.mouse.move(x+1,y+25);
  await expect(root).not.toHaveAttribute('data-pressed','');
  await page.mouse.up();
  await expect(input).toHaveValue('25');
  expect(await page.evaluate(()=>({inputs,commits}))).toEqual({inputs:[],commits:[]});
  await page.mouse.move(x,y);await page.mouse.down();
  await page.mouse.move(x+rect.width*.25,y);
  await expect(input).toHaveValue('50');
  await page.evaluate(()=>elastic.setDisabled(true));
  await expect(input).toBeDisabled();
  await expect(root).not.toHaveAttribute('data-pressed','');
  await page.mouse.up();
  expect(await page.evaluate(()=>({inputs,commits,value:elastic.value}))).toEqual({inputs:[50],commits:[],value:50});
});

test('track drag respects the neighboring thumb and emits a single commit',async({page})=>{
  const lower=page.getByRole('slider',{name:'Minimum'}),upper=page.getByRole('slider',{name:'Maximum'});
  const thumb=page.locator('#a'),rail=await page.locator('#rail').boundingBox(),rect=await thumb.boundingBox();
  expect(rail).not.toBeNull();expect(rect).not.toBeNull();
  const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
  await page.mouse.move(x,y);await page.mouse.down();
  await expect(thumb).toHaveAttribute('data-active','');
  await page.mouse.move(rail.x+rail.width*.35,y);
  await expect(lower).toHaveValue('3');
  await page.mouse.move(rail.x+rail.width*.95,y);
  await expect(lower).toHaveValue('6');await expect(upper).toHaveValue('10');
  expect(await page.evaluate(()=>window.commits)).toEqual([]);
  await page.mouse.up();
  await expect(thumb).not.toHaveAttribute('data-active','');
  expect(await page.evaluate(()=>({inputs,commits,value:track.value}))).toEqual({inputs:[[3,10],[6,10]],commits:[[6,10]],value:[6,10]});
  expect(await page.evaluate(()=>new FormData(document.getElementById('form')).getAll('price[]'))).toEqual(['6','10']);
});

test('track uses visual direction for RTL pointer and keyboard input',async({page})=>{
  await page.locator('#track').evaluate(el=>el.dir='rtl');
  const lower=page.getByRole('slider',{name:'Minimum'}),upper=page.getByRole('slider',{name:'Maximum'});
  const rail=await page.locator('#rail').boundingBox();expect(rail).not.toBeNull();
  await page.mouse.click(rail.x+rail.width*.7,rail.y+rail.height/2);
  await expect(lower).toHaveValue('3');await expect(upper).toHaveValue('10');
  await expect(lower).toBeFocused();
  await lower.press('ArrowRight');await expect(lower).toHaveValue('0');
  expect(await page.evaluate(()=>commits)).toEqual([[3,10],[0,10]]);
});

test('vertical inverted track drag and keyboard share the same value direction',async({page})=>{
  await page.evaluate(()=>{
    const el=id=>document.getElementById(id);
    track.destroy();
    window.track=mountTrackSlider({root:el('track'),axis:el('axis'),rail:el('rail'),thumbs:['a','b'].map(id=>({element:el(id),input:el(id).querySelector('input')}))},
      {min:0,max:10,step:3,minStepsBetweenThumbs:1,values:[0,10],orientation:'vertical',inverted:true,onInput:v=>inputs.push(v),onCommit:v=>commits.push(v)});
  });
  const lower=page.getByRole('slider',{name:'Minimum'}),upper=page.getByRole('slider',{name:'Maximum'});
  await expect(lower).toHaveAttribute('aria-orientation','vertical');
  const rail=await page.locator('#rail').boundingBox(),thumb=await page.locator('#a').boundingBox();
  expect(rail).not.toBeNull();expect(thumb).not.toBeNull();
  const x=thumb.x+thumb.width/2,y=thumb.y+thumb.height/2;
  await page.mouse.move(x,y);await page.mouse.down();
  await page.mouse.move(x,rail.y+rail.height*.35);
  await expect(lower).toHaveValue('3');
  expect(await page.evaluate(()=>commits)).toEqual([]);
  await page.mouse.up();
  await lower.press('ArrowDown');await expect(lower).toHaveValue('6');
  await expect(upper).toHaveValue('10');
  expect(await page.evaluate(()=>commits)).toEqual([[3,10],[6,10]]);
});

test('track marks select a value through the same model and respect readonly',async({page})=>{
  await page.evaluate(()=>{
    const el=id=>document.getElementById(id);
    track.destroy();
    const button=document.createElement('button');
    button.className='palm-ui-slider-track__mark-label';
    button.setAttribute('data-slider-mark','6');button.textContent='Six';el('rail').append(button);
    el('track').setAttribute('data-mark-labels','');
    window.track=mountTrackSlider({root:el('track'),axis:el('axis'),rail:el('rail'),thumbs:['a','b'].map(id=>({element:el(id),input:el(id).querySelector('input')}))},
      {min:0,max:10,step:3,minStepsBetweenThumbs:1,values:[0,10],onInput:v=>inputs.push(v),onCommit:v=>commits.push(v)});
  });
  const mark=page.getByRole('button',{name:'Six',exact:true});
  await mark.click();
  await expect(page.getByRole('slider',{name:'Maximum'})).toHaveValue('6');
  expect(await page.evaluate(()=>({value:track.value,commits}))).toEqual({value:[0,6],commits:[[0,6]]});
  await page.evaluate(()=>{track.setValue([0,10]);track.setReadonly(true)});
  await expect(mark).toBeDisabled();
  expect(await page.evaluate(()=>({value:track.value,commits}))).toEqual({value:[0,10],commits:[[0,6]]});
});
