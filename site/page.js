document.documentElement.classList.add("js");
(function(){
  var SIZE={desktop:[1440,900],phone:[390,844]};
  [].forEach.call(document.querySelectorAll(".viewer"),function(v){
    var fr=v.querySelector("iframe"),stage=v.querySelector(".stage"),open=v.querySelector(".vfoot a"),
        tabs=v.querySelectorAll(".vtabs button"),modes=v.querySelectorAll(".vmode button"),
        mode=window.innerWidth<760?"phone":"desktop";
    function press(list,on){[].forEach.call(list,function(b){b.setAttribute("aria-pressed",b===on?"true":"false");});}
    function fit(){
      var W=SIZE[mode][0],H=SIZE[mode][1],avail=stage.clientWidth,s=Math.min(1,avail/W);
      fr.style.width=W+"px";fr.style.height=H+"px";fr.style.transform="scale("+s+")";
      fr.style.left=Math.max(0,Math.round((avail-W*s)/2))+"px";
      stage.style.height=Math.round(H*s)+"px";stage.classList.toggle("phone",mode==="phone");
      [].forEach.call(modes,function(b){b.setAttribute("aria-pressed",b.getAttribute("data-mode")===mode?"true":"false");});
    }
    [].forEach.call(modes,function(b){b.addEventListener("click",function(){mode=b.getAttribute("data-mode");fit();});});
    [].forEach.call(tabs,function(b){b.addEventListener("click",function(){fr.src=b.getAttribute("data-src");open.href=b.getAttribute("data-src");press(tabs,b);});});
    fr.addEventListener("load",function(){
      try{var p=fr.contentWindow.location.pathname.split("/").pop()||"index.html";
        [].forEach.call(tabs,function(b){if(b.getAttribute("data-src").split("/").pop()===p){press(tabs,b);open.href=b.getAttribute("data-src");}});
      }catch(e){}
    });
    window.addEventListener("resize",fit);fit();
  });
})();
