import {test,expect} from './coverage-fixture.mjs'

const read=page=>page.evaluate(()=>window.mountAudit.read())
const settle=page=>page.evaluate(async()=>{
  // The retired binding may have captured a deferred native reset.
  await new Promise(resolve=>setTimeout(resolve,0))
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
})

for(const [variant,stage] of [['elastic','format'],['track','format'],['multi','format'],['track','summary'],['multi','summary']]){
  for(const action of ['control','input','fail']){
    test('native '+variant+' initialization owns '+stage+' during '+action,async({page})=>{
      const errors=[]
      page.on('pageerror',error=>errors.push(error.message))
      await page.goto('/tests/browser/fixture.html')
      await expect(page.locator('body')).toHaveAttribute('data-ready','true')
      const multi=variant==='multi',elastic=variant==='elastic'
      const value=n=>elastic?n:multi?[n,75]:[n]
      const strings=n=>(Array.isArray(value(n))?value(n):[value(n)]).map(String)
      const state=(n,mounted=true)=>({value:mounted?value(n):null,inputs:strings(n),form:strings(n),active:false})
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
          '<input type="range" min="0" max="100" step="5" value="25" class="palm-ui-slider__input" aria-label="Volume" name="volume"><div class="palm-ui-slider__surface"><span class="palm-ui-slider__fill"></span><span class="palm-ui-slider__label">Volume</span><span class="palm-ui-slider__value"></span></div>':
          '<div class="palm-ui-slider-track__header"><span>Volume</span><span class="palm-ui-slider-track__summary"></span></div><div class="palm-ui-slider-track__axis"><div class="palm-ui-slider-track__rail"><span class="palm-ui-slider-track__fill"></span>'+
          Array.from({length:multi?2:1},(_,i)=>'<span class="palm-ui-slider-track__thumb"><input type="range" min="0" max="100" step="5" value="'+(i?75:25)+'" class="palm-ui-slider-track__native" aria-label="'+(i?'Upper volume':'Volume')+'" name="'+name+'"><span class="palm-ui-slider-track__knob"></span><span class="palm-ui-slider-track__bubble"></span></span>').join('')+
          '</div></div>'
        form.replaceChildren(root)
        const inputs=[...root.querySelectorAll('input[type=range]')]
        const updates=[],commits=[],secondUpdates=[],secondCommits=[]
        let armed=true,duplicate=false,identity=false,first
        const failure=new Error('initial format failed')
        const copy=v=>Array.isArray(v)?[...v]:v
        const value=n=>elastic?n:multi?[n,75]:[n]
        const config=n=>elastic?{value:n}:{values:value(n)}
        const mount=options=>elastic?window.mountElasticSlider(root,inputs[0],{min:0,max:100,step:5,...options}):
          window.mountTrackSlider({root,axis:root.querySelector('.palm-ui-slider-track__axis'),
            rail:root.querySelector('.palm-ui-slider-track__rail'),
            thumbs:inputs.map(input=>({element:input.parentElement,input}))},{min:0,max:100,step:5,...options})
        function act(){
          if(!armed)return
          armed=false
          // Even before the first render completes, the same native
          // controls must not be claimable by another binding.
          try{const unexpected=mount(config(5));unexpected.destroy()}
          catch(error){duplicate=error.message==='Slider already mounted'}
          if(action!=='control'){
            inputs[0].value='50'
            if(inputs[0].value!=='50')throw Error('Failed to establish reentrant input')
            inputs[0].dispatchEvent(new Event('input',{bubbles:true}))
          }
          if(action==='fail')throw failure
        }
        const options={...config(25),format:n=>{if(stage==='format')act();return n+' units'},
          ...(stage==='summary'?{formatSummary:values=>{act();return values.join(' / ')}}:{}),
          onInput:v=>updates.push(copy(v)),onCommit:v=>commits.push(copy(v))}
        try{first=mount(options)}catch(error){
          if(error!==failure)throw error
          identity=true
        }
        const state=b=>({value:b?copy(b.value):null,inputs:inputs.map(i=>i.value),
          form:new FormData(form).getAll(name),
          active:root.hasAttribute('data-pressed')||!!root.querySelector('[data-active]')})
        const afterMount=state(first)
        const initial={duplicate,identity,updates:updates.map(copy),commits:commits.map(copy),afterMount}
        if(first){form.reset();first.destroy()}
        const second=mount({...config(40),format:n=>n+' units',
          onInput:v=>secondUpdates.push(copy(v)),onCommit:v=>secondCommits.push(copy(v))})
        if(first)first.setValue(value(10))
        window.mountAudit={initial,
          read:()=>({state:state(second),updates:updates.map(copy),commits:commits.map(copy),
            secondUpdates:secondUpdates.map(copy),secondCommits:secondCommits.map(copy)}),
          destroy:()=>second.destroy()}
      },{variant,stage,action})
      const input=page.getByRole('slider',{name:'Volume',exact:true})
      try{
        expect(await page.evaluate(()=>window.mountAudit.initial)).toEqual({
          duplicate:true,identity:action==='fail',updates:[],commits:[],afterMount:state(25,action!=='fail')
        })
        await settle(page)
        const expected={state:state(40),updates:[],commits:[],secondUpdates:[],secondCommits:[]}
        expect(await read(page)).toEqual(expected)
        await input.focus()
        await expect(input).toBeFocused()
        await page.keyboard.press('ArrowRight')
        const changed={...expected,state:state(45),secondUpdates:[value(45)],secondCommits:[value(45)]}
        await expect.poll(()=>read(page)).toEqual(changed)
        await settle(page)
        expect(await read(page)).toEqual(changed)
        expect(errors).toEqual([])
      }finally{await page.evaluate(()=>window.mountAudit.destroy())}
    })
  }
}
