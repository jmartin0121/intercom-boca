export function setupInstall(){
 const trigger=document.getElementById('installApp'), box=document.getElementById('installDialog');
 const close=document.getElementById('closeInstall'), status=document.getElementById('installStatus');
 const display=window.matchMedia('(display-mode: standalone)');
 const ready=location.protocol==='https:'||location.hostname==='localhost'||location.hostname==='127.0.0.1';
 let installPrompt=null;
 function update(){trigger.hidden=!ready||display.matches||navigator.standalone===true}
 window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();installPrompt=event;update();
 });
 window.addEventListener('appinstalled',()=>{installPrompt=null;trigger.hidden=true;if(box.open)box.close()});
 display.addEventListener?.('change',update);
 close.addEventListener('click',()=>box.close());
 trigger.addEventListener('click',async()=>{
  if(installPrompt){
   const event=installPrompt;installPrompt=null;
   try{await event.prompt();if((await event.userChoice)?.outcome==='accepted'){trigger.hidden=true;return}}
   catch{}
  }
  status.textContent='Si tu navegador no muestra un aviso de instalación, usa su menú.';
  if(!box.open)box.showModal();
 });
 update();
 if(ready&&'serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
}
