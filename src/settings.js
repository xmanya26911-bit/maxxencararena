import {icon} from './icons.js'
import {clamp} from './route.js'
import {lightingNames, weatherModeNames, timeSpeedNames} from './daynight.js'

export const touchLabels={
  steering:['Slider','Buttons'],
  reach:['Short','Standard','Long'],
  controlSize:['Small','Medium','Large'],
  contrast:['Subtle','Standard','Strong'],
  gyro:['Off','On'],
  gyroSensitivity:['Low','Standard','High']
}
export const groups=[
  ['Video',[
    ['quality','Graphics','Higher detail increases resolution up to 4K/8K, shadows, reflections and foliage.'],
    ['dynamic','Adaptive resolution','Adjust resolution while driving to keep the picture moving smoothly.'],
    ['frameLimit','Frame limit','Choose 30, 60, 120 FPS, or Display for your screen’s native refresh rate.'],
    ['motion','Motion blur','Soften the road and scenery at speed.'],
    ['fps','Show FPS','Display the average frame rate in the corner.'],
    ['fullscreen','Fullscreen','Use the entire screen when supported by the browser.']
  ]],
  ['Driving',[
    ['assist','Handling','Tour helps you hold a line. Sport gives the rear wheels more freedom to slide.'],
    ['gearbox','Transmission','Shift manually with paddles or let the gearbox choose.'],
    ['traffic','Road traffic','Add passing cars and oncoming traffic in free drive.'],
    ['rival','Time trial rival','Follow your best run or the reference car.'],
    ['cinematic','Crash camera','Briefly slow down the view after a major collision.'],
    ['vibration','Controller vibration','Feel steering load and impacts on supported controllers.']
  ]],
  ['View',[
    ['camera','Camera','Choose where to sit. Cycle cameras while driving with C.'],
    ['hands','Driver gloves','Show the driver’s hands in the cockpit.'],
    ['sky','Lighting','Journey evolves along Passo Sera, or choose golden hour, blue hour, night or real-time 24h cycle.'],
    ['weather','Weather','Choose rain, thunderstorm, snow, fog or clear weather.'],
    ['timeSpeed','Day-night pace','Speed of the 24h cycle in Cycle mode.'],
    ['layout','Instruments','Minimal removes the route map and tachometer.'],
    ['imperial','Speed & distance','Use miles and mph or kilometres and km/h.']
  ]],
  ['Audio',[
    ['muted','Sound','Mute or restore the entire mix.'],
    ['sfx','Engine & road','Adjust the engine, traffic, weather and impact sounds.'],
    ['music','Music','Set the volume of the in-car soundtrack.'],
    ['track','Track','Press N while driving to switch tracks.']
  ]],
  ['Touch',[
    ['gyro','Gyroscope steering','Tilt your phone left or right in landscape to steer with full smooth control.'],
    ['gyroSensitivity','Gyro sensitivity','Adjust how far you tilt to reach full steering lock.'],
    ['steering','Touch slider / buttons','Slide to steer precisely, or hold the left and right buttons.'],
    ['reach','Steering travel','Short needs less thumb movement to reach full lock.'],
    ['leftPedals','Pedal side','Swap steering and pedals for left-handed driving.'],
    ['controlSize','Control size','Choose touch targets that fit your hands.'],
    ['contrast','Visibility','Set the contrast of the controls over the road.']
  ]]
]
export function lockReason(app,key){
  const s=app.state,event=s.racing||s.competing
  if(s.pair&&['weather','sky'].includes(key))return 'Set by host'
  if(s.pair&&['traffic','rival','cinematic'].includes(key))return 'Private drive'
  if(event&&['traffic','cinematic'].includes(key)||s.competing&&key==='rival')return s.racing?'Off in trial':'Off in race'
  if(key==='cinematic'&&app.reducedMotion.matches)return 'Reduced motion'
  if(key==='reach'&&app.prefs.steering===1)return 'Slider only'
  if(key==='fullscreen'&&document.fullscreenEnabled===false)return 'Unavailable'
  return ''
}
export function preferenceRows(app,labels,group){
  const p=app.prefs
  const tabs='<div class="settingTabs" role="group" aria-label="Settings categories">'+
    groups.map(([title],i)=>'<button data-action="tab-'+i+'" aria-pressed="'+(i===group)+'">'+title+'</button>').join('')+'</div>'
  const items=groups[group][1].map(([key,title,help])=>{
    const action='set-'+key
    const blocked=lockReason(app,key)
    let control,extra=''
    if(key==='gyro'&&!app.input?.gyro?.supported&&app.prefs.gyro)control='<span class="disabledReason">Unsupported</span>'
    else if(blocked)control='<span class="disabledReason">'+blocked+'</span>'
    else if(key==='sfx'||key==='music'){
      const percent=Math.round(100*p[key])
      return '<label class="row soundLevel" data-action="'+action+'"><span>'+title+'</span><input aria-label="'+title+'" type="range" min="0" max="100" step="1" value="'+percent+'" style="--volume:'+percent+'%"><output>'+percent+'%</output></label>'
    }else if(key in labels||key==='imperial'||key==='leftPedals'){
      const value=key==='imperial'?p.imperial?'mph':'km/h':key==='leftPedals'?p.leftPedals?'Left':'Right':labels[key][p[key]]
      control='<span class="end options">'+icon('minus',18)+'<b>'+value+'</b>'+icon('plus',18)+'</span>'
    }else{
      const on=key==='muted'?!p.muted:key==='fullscreen'?!!document.fullscreenElement:!!p[key]
      control='<span class="switch" aria-hidden="true"></span>'
      extra=' role="switch" aria-checked="'+on+'"'
    }
    return '<button class="row" data-action="'+action+'"'+extra+(blocked?' aria-disabled="true"':'')+'><span>'+title+'</span>'+control+'</button>'
  })
  let extraRow=''
  if(group===4)extraRow='<button class="row" data-action="calibrate-gyro"><span>Calibrate gyro neutral</span><span class="end">Reset tilt centre</span></button>'
  return tabs+'<nav class="setList" aria-label="'+groups[group][0]+'">'+items.join('')+extraRow+'</nav><p class="optionHelp"></p>'
}
export function adjustVolume(menu,target,commit){
  const row=target.closest('.soundLevel')
  if(!row)return
  const app=menu.app,name=row.dataset.action.slice(4)
  const value=clamp(Math.round(Number(target.value)),0,100)
  target.style.setProperty('--volume',value+'%')
  row.querySelector('output').textContent=value+'%'
  app.prefs[name]=value/100
  app.prefs.muted=false
  menu.root.querySelector('[data-action="set-muted"]')?.setAttribute('aria-checked','true')
  app.audio.apply()
  if(commit){
    app.hud.updatePrefs(app.prefs)
    app.save()
  }
}
