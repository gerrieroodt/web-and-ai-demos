document.documentElement.classList.add("js");
(function(){
  var b=document.querySelector(".navbtn"),n=document.getElementById("nav");
  if(b&&n)b.addEventListener("click",function(){var o=n.classList.toggle("open");b.setAttribute("aria-expanded",o?"true":"false");});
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
    var name=f.elements["name"].value.trim(),what=f.elements["what"].value,day=f.elements["day"].value;
    out.textContent="Thank you, "+name+". Demo only: nothing was sent or stored. On a real site this "+what.toLowerCase()+" request"+(day?" for "+day:"")+" would arrive in the owner's inbox and you would see this confirmation.";
    out.focus();
  });
})();
