// chooseAvatar returns a temporary file. Resize/crop locally and persist JPEG bytes.
async function readAvatar(path,page) {
 const canvas=await new Promise(resolve=>page.createSelectorQuery().select('#profile-canvas').fields({node:true}).exec(rows=>resolve(rows&&rows[0]&&rows[0].node)));
 if(!canvas)throw new Error('头像画布未就绪，请重试');
 canvas.width=128;canvas.height=128;
 const image=canvas.createImage();await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error('头像读取失败，请重新选择'));image.src=path;});
 const ctx=canvas.getContext('2d'),side=Math.min(image.width,image.height);
 ctx.fillStyle='#ffffff';ctx.fillRect(0,0,128,128);ctx.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,128,128);
 const file=await new Promise((resolve,reject)=>wx.canvasToTempFilePath({canvas,width:128,height:128,destWidth:128,destHeight:128,fileType:'jpg',quality:.65,success:r=>resolve(r.tempFilePath),fail:()=>reject(new Error('头像处理失败，请重试'))},page));
 const base64=await new Promise((resolve,reject)=>wx.getFileSystemManager().readFile({filePath:file,encoding:'base64',success:r=>resolve(r.data),fail:()=>reject(new Error('头像读取失败，请重新选择'))}));
 if(base64.length>24000 || !base64.startsWith('/9j/'))throw new Error('请选择较小的头像图片');
 return 'data:image/jpeg;base64,'+base64;
}
module.exports={readAvatar};
