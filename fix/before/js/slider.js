/* slider: runs in <head>, so it blocks the page; measures and resizes the hero after the image arrives */
var HeroSlider={init:function(){var h=document.getElementById('hero');if(!h)return;var img=h.getElementsByTagName('img')[0];
 function fit(){h.style.height=Math.round(img.offsetHeight*0.86)+'px';h.style.overflow='hidden'}
 if(img.complete)fit();else img.onload=fit}};
window.addEventListener('load',function(){HeroSlider.init()});
