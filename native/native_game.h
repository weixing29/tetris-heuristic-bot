#include <stdint.h>
#include <string.h>
#include <stdlib.h>
#include <stdio.h>

typedef unsigned char Board[20][10];
typedef struct {int x[4],y[4],left,right,bottom;} Shape;
static Shape shapes[8][4];
static const int turns[]={0,4,4,4,1,4,4,4};
static Board grid;
static int piece,next,rot,x,y,lines,count,over,paused,bot,ready;
static unsigned score;
static uint32_t seed;
static int bag[7],idx;
static char decision[96];

static void initShapes(void){
    const char *base[]={"","....XXXX........","X..XXX...","..XXXX...","XXXX",".XXXX....",".X.XXX...","XX..XX..."};
    for(int t=1;t<=7;t++){
        int n=t==1?4:t==4?2:3;
        for(int r=0;r<turns[t];r++){
            Shape *s=&shapes[t][r];
            s->left=n;
            for(int k=0,j=0;k<n*n;k++) if(base[t][k]=='X'){
                int a=k%n,b=k/n;
                for(int z=0;z<r;z++){int tmp=a;a=n-1-b;b=tmp;}
                s->x[j]=a;s->y[j++]=b;
                if(a<s->left)s->left=a;
                if(a>s->right)s->right=a;
                if(b>s->bottom)s->bottom=b;
            }
        }
    }
}
static int drawBag(void){
    if(idx==7){
        for(int i=0;i<7;i++)bag[i]=i+1;
        for(int i=6;i>0;i--){
            seed=seed*1664525u+1013904223u;
            int j=((uint64_t)seed*(i+1))>>32,tmp=bag[i];
            bag[i]=bag[j];bag[j]=tmp;
        }
        idx=0;
    }
    return bag[idx++];
}
static int fits(Shape s,int a,int b){
    for(int i=0;i<4;i++){
        int c=a+s.x[i],r=b+s.y[i];
        if(c<0||c>=10||r>=20||(r>=0&&grid[r][c]))return 0;
    }
    return 1;
}
static int landing(Shape s,int a,int b){
    while(fits(s,a,b+1))b++;
    return b;
}
static void spawn(void){
    piece=next;next=drawBag();rot=0;
    Shape s=shapes[piece][0];
    x=(9-s.right+s.left)/2-s.left;y=-s.bottom;
    if(!fits(s,x,y)){over=1;bot=0;}
}
static void reset(uint32_t value){
    seed=value;idx=7;memset(grid,0,sizeof grid);
    score=lines=count=over=paused=bot=ready=0;
    decision[0]=0;next=drawBag();spawn();
}
// Compact full rows bottom-up. Candidate boards and the live game share this code.
static int place(Board b,Shape s,int a,int h){
    for(int i=0;i<4;i++)if(h+s.y[i]>=0)b[h+s.y[i]][a+s.x[i]]=piece;
    int dest=19;
    for(int r=19;r>=0;r--)if(memchr(b[r],0,10)){
        if(dest!=r)memcpy(b[dest],b[r],10);
        dest--;
    }
    memset(b,0,(dest+1)*10);
    return dest+1;
}
static void lockPiece(void){
    static const unsigned points[]={0,100,300,500,800};
    int n=place(grid,shapes[piece][rot],x,y);
    score+=points[n]*(1+lines/10);lines+=n;count++;spawn();
}
static void hardDrop(void){
    int h=landing(shapes[piece][rot],x,y);
    score+=2*(h-y);y=h;lockPiece();
}
static void rotatePiece(void){
    const int kicks[]={0,-1,1,-2,2};
    int r=(rot+1)%turns[piece];
    for(int i=0;i<5;i++)if(fits(shapes[piece][r],x+kicks[i],y)){
        x+=kicks[i];rot=r;break;
    }
}
static double evaluate(Board b,int cleared){
    int agg=0,holes=0,bump=0,last=0;
    for(int c=0;c<10;c++){
        int h=0;
        for(int r=0;r<20;r++){
            if(b[r][c]){if(!h)h=20-r;}
            else if(h)holes++;
        }
        agg+=h;if(c)bump+=(h>last?h-last:last-h);last=h;
    }
    return .760666*cleared-.510066*agg-.35663*holes-.184483*bump;
}
static void autoMove(void){
    int target=x,angle=rot;
    double best=-1e9;
    for(int r=0;r<turns[piece];r++){
        Shape s=shapes[piece][r];
        for(int a=-s.left;a<10-s.right;a++){
            if(!fits(s,a,-s.bottom))continue;
            Board b;memcpy(b,grid,sizeof b);
            int n=place(b,s,a,landing(s,a,-s.bottom));
            double value=evaluate(b,n);
            if(value>best){best=value;target=a;angle=r;}
        }
    }
    int moves=(angle-rot+turns[piece])%turns[piece],delta=target-x;
    while(moves-->0)rotatePiece();
    int d=delta<0?-1:1;
    for(int i=0;i<(delta<0?-delta:delta)&&fits(shapes[piece][rot],x+d,y);i++)x+=d;
#ifdef STANDALONE
    int v=(int)((best<0?-best:best)*100+.5);
    wsprintfA(decision,"%c   R%d   X%d   %s%d.%02d"," IJLOSTZ"[piece],rot,x,best<0?"-":"",v/100,v%100);
#else
    sprintf(decision,"%c   R%d   X%d   %.2f"," IJLOSTZ"[piece],rot,x,best);
#endif
    hardDrop();
}
