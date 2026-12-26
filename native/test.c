#include "native_game.h"
#include <assert.h>
int main(void){
 initShapes();
 for(int t=1;t<=7;t++)for(int r=0;r<turns[t];r++){
   Shape s=shapes[t][r];
   for(int a=-s.left;a<10-s.right;a++)assert(landing(s,a,-s.bottom)==19-s.bottom);
 }
 reset(1);
 for(int r=16;r<20;r++)memset(grid[r],2,9);
 piece=1;rot=1;x=7;y=-3;hardDrop();assert(lines==4);
 unsigned seeds[]={1,7,42,777,31337};
 const int expected[][3]={{3000,1198,7935680},{634,240,341222},{3000,1190,7908048},{3000,1198,7933322},{1972,774,3368334}};
 for(int i=0;i<5;i++){
   reset(seeds[i]);
   while(!over&&count<3000){
     autoMove();
     if(count==150||count==3000||over)printf("%u %d %d %u\n",seeds[i],count,lines,score);
   }
   if(count!=expected[i][0]||lines!=expected[i][1]||score!=expected[i][2])return 1;
 }
 return 0;
}
