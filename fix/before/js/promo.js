/* promo bar: injected ABOVE the page two seconds after the text appears, pushing everything down while the visitor is reading */
document.addEventListener('DOMContentLoaded',function(){setTimeout(function(){var p=document.createElement('div');p.id='promo';p.innerHTML='Winter kiln sale: every seconds-shelf mug half price this month. <a href="#gallery" style="color:#fff;font-size:11px">see the shelf</a>';
 var pg=document.getElementById('page');if(pg)pg.insertBefore(p,pg.firstChild)},2000)});
