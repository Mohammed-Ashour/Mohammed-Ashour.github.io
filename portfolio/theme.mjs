export const themeButton = '<button class="theme-switch" data-theme-toggle hidden><canvas aria-hidden="true"></canvas><span></span></button>';

export const themeScript = `<script>
(() => {
  const systemTheme=matchMedia('(prefers-color-scheme: light)');
  const preferenceKey='ashour-cv-theme';
  let preference;
  try {preference=localStorage.getItem(preferenceKey)} catch {}
  function isDaylight(){
    if(preference==='light'||preference==='dark')return preference==='light';
    return systemTheme.matches;
  }
  document.documentElement.dataset.theme=isDaylight()?'light':'dark';
  document.addEventListener('DOMContentLoaded', () => {
    const themeButtons=document.querySelectorAll('[data-theme-toggle]');
    const themeLabel=document.querySelector('.theme-switch span');
    function drawSkyIcon(canvas,daylight){
      canvas.width=canvas.height=21;
      const brush=canvas.getContext('2d');
      for(let row=-10;row<=10;row++)for(let col=-10;col<=10;col++){
        const distance=row*row+col*col;
        if(daylight){
          const ray=distance>=64&&distance<=100&&(row===0||col===0||Math.abs(row)===Math.abs(col));
          if(distance>38&&!ray)continue;
          brush.fillStyle=ray?'#aa692d':distance>26?'#ce893a':'#e9b755';
        }else{
          if(distance>61||(col-4)**2+(row+3)**2<53)continue;
          brush.fillStyle=distance>45?'#9aabc6':'#dfdcc8';
        }
        brush.fillRect(10+col,10+row,1,1);
      }
    }
    function applyTheme(){
      const daylight=isDaylight();
      document.documentElement.dataset.theme=daylight?'light':'dark';
      themeLabel.textContent=daylight?'Daylight':'Deep Space';
      for(const button of themeButtons){
        const action=daylight?'Switch to Deep Space':'Switch to Daylight';
        button.title=action;
        button.setAttribute('aria-label',themeLabel.textContent+' · '+action);
        drawSkyIcon(button.querySelector('canvas'),daylight);
        button.hidden=false;
      }
      document.querySelector('meta[name="theme-color"]').content=daylight?'#f7f4eb':'#141c38';
    }
    for(const button of themeButtons)button.addEventListener('click',()=>{
      preference=isDaylight()?'dark':'light';
      try {localStorage.setItem(preferenceKey,preference)} catch {}
      applyTheme();
    });
    systemTheme.addEventListener('change',()=>{if(!preference)applyTheme()});
    applyTheme();
  });
})();
</script>`;
