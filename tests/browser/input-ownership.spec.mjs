import {test,expect} from './coverage-fixture.mjs'

const read=page=>page.evaluate(()=>window.inputOwnershipAudit.read())
const frames=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))

for(const variant of ['elastic','track','multi']){
  for(const mode of ['nested','same','keyboard-drag','drag']){
    test('native '+variant+' preserves discrete input ownership ('+mode+')',async({page})=>{
      const errors=[]
      page.on('pageerror',error=>errors.push(error.message))
      await page.goto('/tests/browser/fixture.html')
      await expect(page.locator('body')).toHaveAttribute('data-ready','true')
      const multi=variant==='multi',elastic=variant==='elastic'
      const value=n=>elastic?n:multi?[n,75]:[n]
      await page.evaluate(({variant,mode})=>{
        window.elastic.destroy()
        window.track.destroy()
        const elastic=variant==='elastic',multi=variant==='multi'
        const form=document.querySelector('#form')
        const root=document.createElement('div')
        root.id='audit-root'
        root.style.width='300px'
        root.className=elastic?'palm-ui-slider':'palm-ui-slider-track'
        const name=multi?'volume[]':'volume'
        root.innerHTML=elastic?
          '<input type="range" class="palm-ui-slider__input" aria-label="Volume" name="volume"><div class="palm-ui-slider__surface"><span class="palm-ui-slider__fill"></span><span class="palm-ui-slider__label">Volume</span><span class="palm-ui-slider__value"></span></div>':
          '<div class="palm-ui-slider-track__header"><span>Volume</span><span class="palm-ui-slider-track__summary"></span></div><div class="palm-ui-slider-track__axis"><div class="palm-ui-slider-track__rail"><span class="palm-ui-slider-track__fill"></span>'+
          Array.from({length:multi?2:1},(_,i)=>'<span class="palm-ui-slider-track__thumb"><input type="range" class="palm-ui-slider-track__native" aria-label="'+(i?'Upper volume':'Volume')+'" name="'+name+'"><span class="palm-ui-slider-track__knob"></span><span class="palm-ui-slider-track__bubble"></span></span>').join('')+
          '</div></div>'
        form.replaceChildren(root)
        const inputs=[...root.querySelectorAll('input[type=range]')]
        const surface=elastic?root:root.querySelector('.palm-ui-slider-track__axis')
        const updates=[],commits=[]
        let armed=mode==='nested'||mode==='same',pointerId
        const pointer=event=>{pointerId=event.pointerId}
        root.addEventListener('pointerdown',pointer,true)
        const copy=v=>Array.isArray(v)?[...v]:v
        const options={min:0,max:100,step:5,
          onInput:v=>{
            updates.push(copy(v))
            if(!armed)return
            armed=false
            inputs[0].value=String(mode==='nested'?60:30)
            inputs[0].dispatchEvent(new Event('input',{bubbles:true}))
          },
          onCommit:v=>commits.push(copy(v))}
        const binding=elastic?window.mountElasticSlider(root,inputs[0],{...options,value:25}):
          window.mountTrackSlider({root,axis:surface,rail:root.querySelector('.palm-ui-slider-track__rail'),
            thumbs:inputs.map(input=>({element:input.parentElement,input}))},
            {...options,values:multi?[25,75]:[25]})
        window.inputOwnershipAudit={
          read:()=>({model:copy(binding.value),updates:updates.map(copy),commits:commits.map(copy),
            inputs:inputs.map(input=>input.value),submitted:new FormData(form).getAll(name),
            active:root.hasAttribute('data-pressed')||!!root.querySelector('[data-active]'),
            captured:pointerId!==undefined&&surface.hasPointerCapture(pointerId)}),
          destroy:()=>{root.removeEventListener('pointerdown',pointer,true);binding.destroy()}
        }
      },{variant,mode})
      const input=page.getByRole('slider',{name:'Volume',exact:true})
      const root=page.locator('#audit-root')
      const rail=elastic?root:root.locator('.palm-ui-slider-track__rail')
      const state=(n,updates=[],commits=[],active=false)=>{
        const model=value(n),strings=(Array.isArray(model)?model:[model]).map(String)
        return {model,updates:updates.map(value),commits:commits.map(value),
          inputs:strings,submitted:strings,active,captured:active}
      }
      const verify=async expected=>{
        await expect.poll(()=>read(page)).toEqual(expected)
        await frames(page)
        expect(await read(page)).toEqual(expected)
      }
      try{
        await verify(state(25))
        let n,updates,commits
        if(mode==='nested'||mode==='same'){
          await input.focus()
          await expect(input).toBeFocused()
          await page.keyboard.press('ArrowRight')
          n=mode==='nested'?60:30
          updates=mode==='nested'?[30,60]:[30]
          commits=[n]
        }else{
          const box=await rail.boundingBox()
          expect(box?.width).toBeGreaterThan(60)
          expect(box?.height).toBeGreaterThan(0)
          const thumb=elastic?null:await root.locator('.palm-ui-slider-track__thumb').first().boundingBox()
          const x=thumb?thumb.x+thumb.width/2:box.x+box.width*.25
          const y=thumb?thumb.y+thumb.height/2:box.y+box.height/2
          await page.mouse.move(x,y)
          await page.mouse.down()
          await expect(input).toBeFocused()
          await verify(state(25,[],[],true))
          await page.mouse.move(x+box.width*.1,y)
          await verify(state(35,[35],[],true))
          if(mode==='keyboard-drag'){
            await page.keyboard.press('ArrowRight')
            n=40;updates=[35,40];commits=[40]
            await verify(state(n,updates,commits))
          }else{
            n=45;updates=[35,45];commits=[45]
          }
          await page.mouse.move(x+box.width*.2,y)
          await page.mouse.up()
        }
        await verify(state(n,updates,commits))
        // The binding must still accept a new genuine keyboard action.
        await input.focus()
        await expect(input).toBeFocused()
        await page.keyboard.press('ArrowRight')
        await verify(state(n+5,[...updates,n+5],[...commits,n+5]))
        expect(errors).toEqual([])
      }finally{await page.evaluate(()=>window.inputOwnershipAudit.destroy())}
    })
  }
}
