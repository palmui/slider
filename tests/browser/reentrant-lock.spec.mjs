import {test,expect} from './coverage-fixture.mjs'

const read=page=>page.evaluate(()=>window.nativeSliderAudit.read())
const frames=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))

for(const variant of ['elastic','track','multi']){
  for(const interaction of ['keyboard','click','drag']){
    for(const mode of ['lock','accept','replace','readonly','destroy']){
      test('native '+variant+' '+interaction+' respects reentrant '+mode,async({page})=>{
        await page.goto('/tests/browser/fixture.html')
        await expect(page.locator('body')).toHaveAttribute('data-ready','true')
        const errors=[]
        page.on('pageerror',error=>errors.push(error.message))
        const multi=variant==='multi',elastic=variant==='elastic'
        const value=n=>elastic?n:multi?[n,75]:[n]
        const strings=v=>(Array.isArray(v)?v:[v]).map(String)
        await page.evaluate(({variant,mode})=>{
          window.elastic.destroy()
          window.track.destroy()
          const elastic=variant==='elastic',multi=variant==='multi'
          const form=document.querySelector('#form')
          const fieldset=document.createElement('fieldset')
          fieldset.id='audit-fieldset'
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
          fieldset.append(root)
          form.replaceChildren(fieldset)
          const inputs=[...root.querySelectorAll('input[type=range]')]
          const updates=[],commits=[]
          let intercept=true,binding
          const copy=v=>Array.isArray(v)?[...v]:v
          const options={min:0,max:100,step:5,
            onInput:v=>{
              updates.push(copy(v))
              if(!intercept)return
              intercept=false
              if(mode==='lock')fieldset.disabled=true
              else if(mode==='replace')binding.setValue(elastic?80:multi?[10,75]:[80])
              else if(mode==='readonly')binding.setReadonly(true)
              else if(mode==='destroy')binding.destroy()
            },onCommit:v=>commits.push(copy(v))}
          binding=elastic?window.mountElasticSlider(root,inputs[0],{...options,value:25}):
            window.mountTrackSlider({root,axis:root.querySelector('.palm-ui-slider-track__axis'),
              rail:root.querySelector('.palm-ui-slider-track__rail'),
              thumbs:inputs.map(input=>({element:input.parentElement,input}))},
              {...options,values:multi?[25,75]:[25]})
          window.nativeSliderAudit={
            read:()=>({model:copy(binding.value),updates:updates.map(copy),commits:commits.map(copy),
              active:root.hasAttribute('data-pressed')||!!root.querySelector('[data-active]'),
              inputs:inputs.map(input=>input.value),disabled:inputs.map(input=>input.matches(':disabled')),
              submitted:new FormData(form).getAll(name)}),
            unlock:()=>{fieldset.disabled=false;binding.setReadonly(false)},
            destroy:()=>binding.destroy()
          }
        },{variant,mode})
        const input=page.getByRole('slider',{name:'Volume',exact:true})
        const root=page.locator('#audit-root')
        const rail=elastic?root:root.locator('.palm-ui-slider-track__rail')
        const amount=interaction==='keyboard'?30:interaction==='click'?45:35
        const proposed=value(amount)
        const authoritative=mode==='replace'?value(multi?10:80):proposed
        const accepted=mode==='accept'
        const state=(model,updates,commits,active=false,locked=false)=>({
          model,updates,commits,active,inputs:strings(model),
          disabled:strings(model).map(()=>locked),submitted:locked?[]:strings(model)
        })
        const verify=async expected=>{
          await expect.poll(()=>read(page)).toEqual(expected)
          await frames(page)
          expect(await read(page)).toEqual(expected)
        }
        try{
          expect(await read(page)).toEqual(state(value(25),[],[]))
          if(interaction==='keyboard'){
            await input.focus()
            await expect(input).toBeFocused()
            await page.keyboard.press('ArrowRight')
          }else{
            const box=await rail.boundingBox()
            expect(box?.width).toBeGreaterThan(60)
            expect(box?.height).toBeGreaterThan(0)
            if(interaction==='click'){
              const point={x:box.x+box.width*.45,y:box.y+box.height/2}
              expect(await rail.evaluate((el,p)=>el.contains(document.elementFromPoint(p.x,p.y)),point)).toBe(true)
              await page.mouse.click(point.x,point.y)
            }else{
              const thumb=elastic?null:await root.locator('.palm-ui-slider-track__thumb').first().boundingBox()
              const x=thumb?thumb.x+thumb.width/2:box.x+box.width*.25
              const y=thumb?thumb.y+thumb.height/2:box.y+box.height/2
              await page.mouse.move(x,y)
              await page.mouse.down()
              await expect(input).toBeFocused()
              await expect.poll(async()=> (await read(page)).active).toBe(true)
              await page.mouse.move(x+box.width*.1,y)
              await verify(state(authoritative,[proposed],[],accepted,mode==='lock'))
              if(!accepted)await page.mouse.move(x+box.width*.2,y)
              await page.mouse.up()
            }
          }
          const commits=accepted?[proposed]:[]
          await verify(state(authoritative,[proposed],commits,false,mode==='lock'))
          if(mode!=='destroy'){
            // Recovery must accept real new input without replaying a retired gesture.
            await page.evaluate(()=>window.nativeSliderAudit.unlock())
            const next=value((Array.isArray(authoritative)?authoritative[0]:authoritative)+5)
            await input.focus()
            await expect(input).toBeFocused()
            await page.keyboard.press('ArrowRight')
            await verify(state(next,[proposed,next],[...commits,next]))
          }else{
            await input.focus()
            await page.keyboard.press('ArrowRight')
            // Destroy relinquishes DOM ownership; no more binding notifications.
            const after=await read(page)
            expect(after.model).toEqual(authoritative)
            expect(after.updates).toEqual([proposed])
            expect(after.commits).toEqual([])
          }
          expect(errors).toEqual([])
        }finally{
          await page.evaluate(()=>window.nativeSliderAudit.destroy())
        }
      })
    }
  }
}
