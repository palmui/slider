import {test,expect} from './coverage-fixture.mjs'

const read=page=>page.evaluate(()=>window.formatAudit.read())
const frames=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))

for(const [variant,stage] of [['elastic','format'],['track','format'],['multi','format'],['track','summary'],['multi','summary']]){
  for(const action of ['replace','destroy','same','accept']){
    test('native '+variant+' '+stage+' respects formatter '+action,async({page})=>{
      const errors=[]
      page.on('pageerror',error=>errors.push(error.message))
      await page.goto('/tests/browser/fixture.html')
      await expect(page.locator('body')).toHaveAttribute('data-ready','true')
      const multi=variant==='multi',elastic=variant==='elastic'
      const value=n=>elastic?n:multi?[n,75]:[n]
      await page.evaluate(({variant,stage,action})=>{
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
        const updates=[],commits=[]
        let armed=false,calls=0,snapshot=null,binding
        const copy=v=>Array.isArray(v)?[...v]:v
        const value=n=>elastic?n:multi?[n,75]:[n]
        const dom=()=>({
          inputs:inputs.map(input=>input.value),
          aria:inputs.map(input=>input.getAttribute('aria-valuetext')),
          labels:[...root.querySelectorAll('.palm-ui-slider__value,.palm-ui-slider-track__bubble')].map(el=>el.textContent),
          summary:root.querySelector('.palm-ui-slider-track__summary')?.textContent??null,
          submitted:new FormData(form).getAll(name),
          active:root.hasAttribute('data-pressed')||!!root.querySelector('[data-active]')
        })
        function formatAction(n){
          if(!armed||n!==30)return
          // Stop a broken recursive renderer deterministically without relying
          // on the browser's stack limit. This exception is not expected.
          if(++calls>4)throw Error('Recursive formatter did not settle')
          if(action==='same'){binding.setValue(value(30));return}
          armed=false
          if(action==='replace')binding.setValue(value(multi?10:80))
          if(action==='destroy'){binding.destroy();snapshot=dom()}
        }
        const options={min:0,max:100,step:5,
          format:n=>{if(stage==='format')formatAction(n);return n+' units'},
          ...(stage==='summary'?{formatSummary:values=>{formatAction(values[0]);return values.join(' / ')}}:{}),
          onInput:v=>updates.push(copy(v)),onCommit:v=>commits.push(copy(v))}
        binding=elastic?window.mountElasticSlider(root,inputs[0],{...options,value:25}):
          window.mountTrackSlider({root,axis:root.querySelector('.palm-ui-slider-track__axis'),
            rail:root.querySelector('.palm-ui-slider-track__rail'),
            thumbs:inputs.map(input=>({element:input.parentElement,input}))},
            {...options,values:multi?[25,75]:[25]})
        armed=true
        window.formatAudit={
          read:()=>({model:copy(binding.value),updates:updates.map(copy),commits:commits.map(copy),dom:dom(),snapshot}),
          destroy:()=>binding.destroy()
        }
      },{variant,stage,action})
      const input=page.getByRole('slider',{name:'Volume',exact:true})
      const state=(n,updates=[],commits=[])=>{
        const model=value(n),values=Array.isArray(model)?model:[model]
        const labels=values.map(v=>v+' units')
        return {model,updates,commits,dom:{inputs:values.map(String),aria:labels,labels,
          summary:elastic?null:stage==='summary'?values.join(' / '):labels.join(' – '),
          submitted:values.map(String),active:false},snapshot:null}
      }
      const verify=async expected=>{
        await expect.poll(()=>read(page)).toEqual(expected)
        await frames(page)
        expect(await read(page)).toEqual(expected)
      }
      try{
        expect(await read(page)).toEqual(state(25))
        await input.focus()
        await expect(input).toBeFocused()
        await page.keyboard.press('ArrowRight')
        if(action==='destroy'){
          const retired=await read(page)
          expect(retired.snapshot).not.toBeNull()
          expect(retired).toEqual({model:value(30),updates:[],commits:[],dom:retired.snapshot,snapshot:retired.snapshot})
          await frames(page)
          expect(await read(page)).toEqual(retired)
          await page.keyboard.press('ArrowRight')
          const after=await read(page)
          expect(after.model).toEqual(value(30))
          expect(after.updates).toEqual([])
          expect(after.commits).toEqual([])
        }else{
          const n=action==='replace'?(multi?10:80):30
          const accepted=action!=='replace'
          const updates=accepted?[value(30)]:[],commits=accepted?[value(30)]:[]
          await verify(state(n,updates,commits))
          // A superseded or same-value render must not disable later input.
          await page.keyboard.press('ArrowRight')
          await verify(state(n+5,[...updates,value(n+5)],[...commits,value(n+5)]))
        }
        expect(errors).toEqual([])
      }finally{await page.evaluate(()=>window.formatAudit.destroy())}
    })
  }
}
