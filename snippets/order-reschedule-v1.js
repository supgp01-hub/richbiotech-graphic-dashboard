(function(w){
'use strict';
function changed(root){var date=document.getElementById('om-dl');return !!(root&&w._rbUser&&w._rbUser.role==='sup'&&root.getAttribute('data-original-deadline')&&date&&date.value!==root.getAttribute('data-original-deadline'));}
w.rbOrderDeadlineChanged=changed;
w.rbOrderRescheduleFooter=function(root,primary,secondary,save,isNew){if(isNew||!w._rbUser||w._rbUser.role!=='sup')return false;if(secondary){secondary.textContent='บันทึกการแก้ไข';secondary.style.display='';secondary.onclick=save;}if(!changed(root))return false;primary.style.display='';primary.textContent='บันทึกวันสั่งงาน';primary.onclick=save;if(secondary)secondary.style.display='none';return true;};
})(window);
