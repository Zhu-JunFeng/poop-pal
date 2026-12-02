import {reviewContent} from '../src/content-preflight';
import {Wechat} from '../src/wechat';

test.each([
 ['PATCH','/me/profile',{nickname:'  新名字  '},'新名字'],
 ['POST','/teams',{name:'  测试队  ',type:'pal'},'测试队'],
 ['PATCH','/teams/example',{name:'修改队名'},'修改队名'],
 ['POST','/records/example/reactions',{text:'  加油  '},'加油'],
 ['POST','/records',{shape:1,note:'测试备注'},'测试备注']
])('reviews validated text before writes: %s %s',async(method,path,body,expected)=>{
 const check=jest.fn().mockResolvedValue(undefined);
 await reviewContent({check} as unknown as Wechat,method,path,body,'test-openid');
 expect(check).toHaveBeenCalledWith(expected,'test-openid');
});
test('invalid payload never reaches external moderation and rejection propagates',async()=>{
 const check=jest.fn().mockRejectedValue(new Error('review rejected'));
 await expect(reviewContent({check} as unknown as Wechat,'PATCH','/me/profile',{nickname:'',extra:1},'test')).rejects.toThrow();
 expect(check).not.toHaveBeenCalled();
 await expect(reviewContent({check} as unknown as Wechat,'PATCH','/me/profile',{nickname:'新名字'},'test')).rejects.toThrow('review rejected');
});
test('missing optional text and sticker-only replies make no external request',async()=>{
 const check=jest.fn();
 for(const [method,path,body] of [['PATCH','/me/profile',{birthday:null}],['POST','/records',{shape:1,note:null}],['POST','/records/example/reactions',{sticker:19}]] as const)await reviewContent({check} as unknown as Wechat,method,path,body,'test');
 expect(check).not.toHaveBeenCalled();
});
