import {test,expect} from './coverage-fixture.mjs'

const read=page=>page.evaluate(()=>window.exceptionAudit.read())
const frames=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))

for(const variant of ['elastic','track','multi']){
  const elastic=variant==='elastic',multi=variant==='multi'
  const value=n=>elastic?n:multi?[n,75]:[n]
  for(const stage of ['format','onInput','onCommit',...(!elastic?['summary']:[])]){
    const formatting=stage==='format'||stage==='summary'
    const modes=['keyboard','click','drag',...(formatting?['write']:[]),...(!elastic&&formatting?['start']:[])]
    for(const mode of modes){
      test('native '+variant+' '+mode+' recovers from '+stage+' exception',async({page})=>{
        await page.goto('/tests/browser/fixture.html')
        await expect(page.locator('body')).toHaveAttribute('data-ready','true')
        const errors=[]
        page.on('pageerror',error=>errors.push(error.message))
        await page.evaluate(({variant,stage,mode})=>{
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
          const captureOwner=elastic?root:root.querySelector('.palm-ui-slider-track__axis')
          const updates=[],commits=[],reported=[]
          const original=new Error('audit '+stage+' failed')
          let armed=false,calls=0,pointerId
          root.addEventListener('pointerdown',event=>{pointerId=event.pointerId},true)
          const observe=event=>reported.push(event.error===original)
          window.addEventListener('error',observe)
          const copy=v=>Array.isArray(v)?[...v]:v
          const value=n=>elastic?n:multi?[n,75]:[n]
          function fail(name){
            if(armed&&stage===name){armed=false;calls++;throw original}
          }
          const options={min:0,max:100,step:5,
            format:n=>{if(mode==='start'||(n!==25&&n!==75))fail('format');return n+' units'},
            ...(stage==='summary'?{formatSummary:values=>{if(mode==='start'||values[0]!==25)fail('summary');return values.join(' / ')}}:{}),
            onInput:v=>{updates.push(copy(v));fail('onInput')},
            onCommit:v=>{commits.push(copy(v));fail('onCommit')}}
          const binding=elastic?window.mountElasticSlider(root,inputs[0],{...options,value:25}):
            window.mountTrackSlider({root,axis:captureOwner,rail:root.querySelector('.palm-ui-slider-track__rail'),
              thumbs:inputs.map(input=>({element:input.parentElement,input}))},
              {...options,values:multi?[25,75]:[25]})
          armed=true
          window.exceptionAudit={
            read:()=>({model:copy(binding.value),updates:updates.map(copy),commits:commits.map(copy),
              inputs:inputs.map(input=>input.value),aria:inputs.map(input=>input.getAttribute('aria-valuetext')),
              labels:[...root.querySelectorAll('.palm-ui-slider__value,.palm-ui-slider-track__bubble')].map(el=>el.textContent),
              summary:root.querySelector('.palm-ui-slider-track__summary')?.textContent??null,
              submitted:new FormData(form).getAll(name),
              active:root.hasAttribute('data-pressed')||!!root.querySelector('[data-active]'),
              captured:pointerId!==undefined&&captureOwner.hasPointerCapture(pointerId),
              calls,reported:[...reported]}),
            write:n=>{try{binding.setValue(value(n));return false}catch(error){return error===original}},
            destroy:()=>{window.removeEventListener('error',observe);binding.destroy()}
          }
        },{variant,stage,mode})
        const input=page.getByRole('slider',{name:'Volume',exact:true})
        const root=page.locator('#audit-root')
        const rail=elastic?root:root.locator('.palm-ui-slider-track__rail')
        const amount=mode==='start'?25:mode==='click'?45:mode==='drag'?35:30
        const proposed=value(amount)
        const state=(n,updates=[],commits=[],fallback=false,calls=0,reported=[])=>{
          const model=value(n),values=Array.isArray(model)?model:[model]
          const labels=values.map(v=>fallback?String(v):v+' units')
          return {model,updates,commits,inputs:values.map(String),aria:labels,labels,
            summary:elastic?null:stage==='summary'&&!fallback?values.join(' / '):labels.join(' – '),
            submitted:values.map(String),active:false,captured:false,calls,reported}
        }
        const verify=async expected=>{
          await expect.poll(()=>read(page)).toEqual(expected)
          await frames(page)
          expect(await read(page)).toEqual(expected)
        }
        try{
          expect(await read(page)).toEqual(state(25))
          let move
          if(mode==='write'){
            expect(await page.evaluate(()=>window.exceptionAudit.write(30))).toBe(true)
          }else if(mode==='keyboard'){
            await input.focus()
            await expect(input).toBeFocused()
            await page.keyboard.press('ArrowRight')
          }else{
            const box=await rail.boundingBox()
            expect(box?.width).toBeGreaterThan(60)
            expect(box?.height).toBeGreaterThan(0)
            if(mode==='click'){
              const point={x:box.x+box.width*.45,y:box.y+box.height/2}
              expect(await rail.evaluate((el,p)=>el.contains(document.elementFromPoint(p.x,p.y)),point)).toBe(true)
              await page.mouse.click(point.x,point.y)
            }else{
              const thumb=elastic?null:await root.locator('.palm-ui-slider-track__thumb').first().boundingBox()
              const x=thumb?thumb.x+thumb.width/2:box.x+box.width*.25
              const y=thumb?thumb.y+thumb.height/2:box.y+box.height/2
              await page.mouse.move(x,y)
              await page.mouse.down()
              move=ratio=>page.mouse.move(x+box.width*ratio,y)
              if(mode!=='start'){
                await expect(input).toBeFocused()
                await expect.poll(async()=> (await read(page)).captured).toBe(true)
                await move(.1)
              }
              if(stage==='onCommit')await page.mouse.up()
            }
          }
          const updates=formatting?[]:[proposed],commits=stage==='onCommit'?[proposed]:[]
          const reported=mode==='write'?[]:[true]
          const failed=state(amount,updates,commits,formatting,1,reported)
          await verify(failed)
          if(move&&stage!=='onCommit'){
            await move(.2)
            await page.mouse.up()
            await verify(failed)
          }
          await input.focus()
          await expect(input).toBeFocused()
          await page.keyboard.press('ArrowRight')
          const next=value(amount+5)
          await verify(state(amount+5,[...updates,next],[...commits,next],false,1,reported))
          expect(errors).toEqual(mode==='write'?[]:['audit '+stage+' failed'])
        }finally{await page.evaluate(()=>window.exceptionAudit.destroy())}
      })
    }
  }
}
