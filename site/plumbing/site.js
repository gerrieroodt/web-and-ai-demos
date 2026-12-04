document.documentElement.classList.add("js");
(function(){
  var b=document.querySelector(".navbtn"),n=document.getElementById("nav");
  if(b&&n)b.addEventListener("click",function(){var o=n.classList.toggle("open");b.setAttribute("aria-expanded",o?"true":"false");});
  var fb=document.querySelectorAll(".filters button"),items=document.querySelectorAll(".gal li"),count=document.getElementById("count");
  [].forEach.call(fb,function(btn){btn.addEventListener("click",function(){
    var c=btn.getAttribute("data-cat"),shown=0;
    [].forEach.call(fb,function(x){x.setAttribute("aria-pressed",x===btn?"true":"false");});
    [].forEach.call(items,function(li){var on=c==="all"||li.getAttribute("data-cat")===c;li.hidden=!on;if(on)shown++;});
    if(count)count.textContent="Showing "+shown+" of "+items.length+" jobs";
  });});
  var f=document.querySelector("form[data-demo]");
  if(!f)return;
  f.addEventListener("submit",function(e){
    e.preventDefault();
    var ok=true,first=null,out=document.getElementById("result");
    [].forEach.call(f.querySelectorAll("[required]"),function(el){
      var err=document.getElementById(el.id+"-err"),bad=!el.value.trim();
      el.setAttribute("aria-invalid",bad?"true":"false");
      if(err)err.textContent=bad?"Please fill in this field.":"";
      if(bad){ok=false;if(!first)first=el;}
    });
    if(!ok){out.textContent="";first.focus();return;}
    var name=f.elements["name"].value.trim(),job=f.elements["job"].value,urg=f.elements["urgency"].value;
    out.textContent="Thanks, "+name+". Demo only: nothing was sent or stored. On a real site your "+job.toLowerCase()+" request ("+urg.toLowerCase()+") would reach the office and you would see this confirmation.";
    out.focus();
  });
})();
