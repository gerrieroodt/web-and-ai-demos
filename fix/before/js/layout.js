/* layout helper: equalises column heights by reading and writing layout in a loop (forced reflow), again and again */
function equalise(){var c=document.querySelectorAll('.col3'),m=0,i,r;for(r=0;r<40;r++){for(i=0;i<c.length;i++){c[i].style.minHeight='';m=Math.max(m,c[i].offsetHeight)}for(i=0;i<c.length;i++){c[i].style.minHeight=m+'px';void c[i].offsetHeight}}}
document.addEventListener('DOMContentLoaded',equalise);window.addEventListener('load',equalise);
var _burn=0;for(var _i=0;_i<12000000;_i++){_burn+=Math.sqrt(_i)%7}
