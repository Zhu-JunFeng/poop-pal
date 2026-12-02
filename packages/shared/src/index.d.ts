export const content: {version:string;achievements:Array<{code:string;name:string;category:string;rarity:string;condition:{type:string;value:number;key:string;description:string};hidden:boolean;active:boolean}>; reviews:Array<{id:number;text:string;tags:string[]}>;fortunes:string[];questions:Array<{text:string;options:string[];weights:number[]}>;personas:Array<{typeCode:string;typeName:string;tagline:string;bestBuddy:string}>};
export const SHAPES:Array<{id:number;name:string;code:string}>;
export const RARITY:number[];
export function dayKeyOf(date:Date|string,cutoff?:number):string;
export function addDays(day:string,n:number):string;
export function weekKeyOf(day:string):string;
export function dayStart(day:string):Date;
export function reportWindow(date:Date):{start:Date;end:Date;key:string};
export function rescueAvailable(user:{lastRecordDay:string|null;streak:number;rescueUsedAt:Date|null},now:Date):boolean;
export function visibleStreak(user:{lastRecordDay:string|null;streak:number},now:Date):number;
export interface MemberScore {userId:string;streak:number;A:number;R:number;I:number;D:number;C:number}
export function teamIndex(members:MemberScore[],fullAttendance:boolean):{s:number;k:number;memberScores:Array<MemberScore & {m:number}>;fullAttendance:boolean};
export function tierOf(kind:'personal'|'team',value:number):{name:string;code:number;next:number|null;progress:number};
export function persona(answers:number[]):{typeCode:string;typeName:string;tagline:string;bestBuddy:string;bars:Array<{name:string;value:number}>;traits:string[]};
export function crest(seed:number):{cells:number[][];seed:number};

export const personaV2Content:{version:string;questions:Array<{text:string;options:string[];axis:number;scores:number[]}>;types:Array<{typeName:string;tagline:string;buddyIndex:number;matching:string}>};
export function personaV2(answers:number[]):ReturnType<typeof persona> & {version:string;matching:string};

export const homeCopy:{version:string;fortunes:string[];interaction:string[]};

export const SHAPE_VARIANTS: {id:string; shape:number; name:string; code:string; artId:number}[];
export function shapeLook(shape:number, variant?:string|null): {name:string;code:string;artId?:number};
