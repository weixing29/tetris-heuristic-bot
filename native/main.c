#define UNICODE
#define _UNICODE
#include <windows.h>
#include <windowsx.h>
#include "native_game.h"
#include "build/version.h"
#define WIDE_LITERAL(v) L##v
#define WIDE(v) WIDE_LITERAL(v)

enum {W=1100,H=720};
static HDC dc;
static HBITMAP image,oldImage;
static HFONT font[4];
static void *sky;
static RECT view;
static DWORD last;
static const COLORREF colors[]={0,0xe8d44d,0xfa7c5b,0x3ca1f5,0x3cd9f5,0xa0e75e,0xf26ec5,0x6b59f2};
#define MINT RGB(85,255,226)
#define PINK RGB(255,111,192)
#define DIM RGB(196,187,232)
#define WHITE RGB(255,255,255)
#define PANEL RGB(26,19,57)
#define EDGE RGB(103,86,155)
#define DARK RGB(13,10,35)

static void box(int a,int b,int w,int h,COLORREF color){
    RECT q={a,b,a+w,b+h};
    SetDCBrushColor(dc,color);
    FillRect(dc,&q,GetStockObject(DC_BRUSH));
}
static void panel(int a,int b,int w,int h,COLORREF bg,COLORREF edge){
    SetDCPenColor(dc,edge);SetDCBrushColor(dc,bg);
    RoundRect(dc,a,b,a+w,b+h,18,18);
}
static void label(int a,int b,int w,int h,const WCHAR *str,int size,COLORREF ink,int align){
    RECT q={a,b,a+w,b+h};
    HFONT prev=SelectObject(dc,font[size]);
    SetTextColor(dc,ink);
    DrawTextW(dc,str,-1,&q,DT_SINGLELINE|DT_VCENTER|DT_NOPREFIX|align);
    SelectObject(dc,prev);
}
static void center(int a,int b,int w,int h,const WCHAR *str,int size,COLORREF ink){
    label(a,b,w,h,str,size,ink,DT_CENTER);
}
static void cell(int a,int b,int t,int ghost){
    COLORREF col=colors[t];
    if(ghost){panel(a+1,b+1,28,28,PANEL,col);return;}
    panel(a+1,b+1,28,28,col,col);
    box(a+5,b+2,20,2,RGB(245,242,255));
    box(a+4,b+24,22,4,(col>>1)&0x7f7f7f);
    box(a+5,b+6,4,2,WHITE);
}
static void pieceAt(Shape s,int a,int b,int t,int ghost){
    for(int i=0;i<4;i++)if(b+s.y[i]>=0)
        cell(400+30*(a+s.x[i]),60+30*(b+s.y[i]),t,ghost);
}
static void stat(int b,const WCHAR *name,int v){
    WCHAR buf[32];wsprintfW(buf,L"%d",v);
    label(170,b,100,30,name,0,DIM,DT_LEFT);
    label(250,b,106,30,buf,1,WHITE,DT_RIGHT);
}
static void action(int a,int b,int w,const WCHAR *name,int bright){
    panel(a,b,w,46,bright?MINT:RGB(54,42,94),bright?WHITE:EDGE);
    center(a,b,w,46,name,0,bright?DARK:WHITE);
}
static void paint(void){
    BITMAPINFO bi={0};
    bi.bmiHeader.biSize=sizeof(BITMAPINFOHEADER);
    bi.bmiHeader.biWidth=550;bi.bmiHeader.biHeight=-360;
    bi.bmiHeader.biPlanes=1;bi.bmiHeader.biBitCount=32;
    StretchDIBits(dc,0,0,W,H,0,0,550,360,sky,&bi,DIB_RGB_COLORS,SRCCOPY);
    panel(146,170,230,244,PANEL,EDGE);
    label(170,181,180,30,L"S C O R E",1,MINT,0);
    WCHAR buf[80];wsprintfW(buf,L"%06u",score);
    label(168,210,200,48,buf,3,WHITE,0);
    stat(266,L"等级",1+lines/10);
    box(170,303,184,6,DARK);box(170,303,184*(lines%10)/10,6,PINK);
    stat(324,L"消行",lines);stat(365,L"方块",count);
    panel(146,432,230,227,PANEL,EDGE);
    label(170,444,180,30,L"C O N T R O L S",1,PINK,0);
    const WCHAR *names[]={L"移动",L"旋转",L"软降",L"硬降",L"暂停 / 重开"};
    const WCHAR *keys[]={L"←   →",L"↑",L"↓",L"Space",L"P   /   R"};
    for(int i=0;i<5;i++){
        label(170,480+i*33,100,30,names[i],0,DIM,0);
        label(258,480+i*33,96,30,keys[i],0,WHITE,DT_RIGHT);
    }
    panel(724,112,230,160,PANEL,EDGE);
    label(748,125,162,28,L"N E X T",1,MINT,0);
    Shape n=shapes[next][0];
    for(int i=0;i<4;i++)cell(824+30*n.x[i]-15*(n.left+n.right),193+30*n.y[i]-(next==1?30:15),next,0);
    panel(724,290,230,184,PANEL,EDGE);
    center(724,301,230,35,over?L"游戏结束":ready?L"准备就绪":paused?L"已暂停":bot?L"AI 对局中":L"手动对局",0,MINT);
    action(742,345,194,bot?L"停止 AI   [B]":L"AI 自动对局   [B]",1);
    action(742,405,92,paused?L"继续":L"暂停",0);action(844,405,92,L"重开",0);
    panel(724,492,230,120,PANEL,EDGE);
    label(744,505,184,28,L"AI  /  最近决策",0,PINK,0);
    MultiByteToWideChar(CP_ACP,0,decision,-1,buf,80);
    center(728,538,222,28,*decision?buf:L"等待 AI 接管",0,WHITE);
    wsprintfW(buf,L"平均消行  %d.%03d",count?lines/count:0,count?lines%count*1000/count:0);
    center(728,570,222,28,buf,0,DIM);
    panel(389,49,322,622,PANEL,MINT);
    box(400,60,300,600,DARK);
    for(int i=1;i<20;i++)box(400,60+i*30,300,1,RGB(36,28,63));
    for(int i=1;i<10;i++)box(400+i*30,60,1,600,RGB(36,28,63));
    if(ready){
        const char *rows[]={"2000000000","2000000044","2200550044","4405500633","4411110663","7702220603"};
        for(int i=0;i<6;i++)for(int j=0;j<10;j++)if(rows[i][j]!='0')
            cell(400+30*j,480+30*i,rows[i][j]-'0',0);
        pieceAt(shapes[6][0],3,1,6,0);
    }else{
        for(int i=0;i<20;i++)for(int j=0;j<10;j++)if(grid[i][j])cell(400+j*30,60+i*30,grid[i][j],0);
        if(!over){
            Shape s=shapes[piece][rot];
            pieceAt(s,x,landing(s,x,y),piece,1);pieceAt(s,x,y,piece,0);
        }
    }
    if(ready||paused||over){
        if(!ready)panel(418,278,264,138,PANEL,EDGE);
        center(420,290,260,48,ready?L"READY?":over?L"GAME OVER":L"PAUSED",2,WHITE);
        action(440,348,220,ready?L"▶   开始游戏":over?L"重新开始":L"继续游戏",1);
    }
}
static void input(int key){
    if(key=='R')reset(GetTickCount());
    else if(key=='B'){
        if(over)reset(GetTickCount());
        ready=paused=0;bot=!bot;
    }else if(key==VK_RETURN||key=='P'){
        if(over && key==VK_RETURN)reset(GetTickCount());
        else if(ready&&key==VK_RETURN)ready=0;
        else if(!ready&&!over)paused=!paused;
    }else if(!bot&&!paused&&!over){
        if(key!=VK_SPACE&&(key<VK_LEFT||key>VK_DOWN))return;
        if(ready){ready=0;last=GetTickCount();if(key==VK_SPACE)return;}
        if(key==VK_SPACE){hardDrop();last=GetTickCount();}
        if(key==VK_UP)rotatePiece();
        if(key==VK_DOWN&&fits(shapes[piece][rot],x,y+1))y++;
        if(key==VK_LEFT&&fits(shapes[piece][rot],x-1,y))x--;
        if(key==VK_RIGHT&&fits(shapes[piece][rot],x+1,y))x++;
        return;
    }
    last=GetTickCount();
}
static LRESULT CALLBACK events(HWND win,UINT msg,WPARAM wp,LPARAM lp){
    switch(msg){
    case WM_CREATE:{
        HDC screen=GetDC(win);
        dc=CreateCompatibleDC(screen);image=CreateCompatibleBitmap(screen,W,H);
        ReleaseDC(win,screen);oldImage=SelectObject(dc,image);
        SelectObject(dc,GetStockObject(DC_BRUSH));SelectObject(dc,GetStockObject(DC_PEN));
        SetBkMode(dc,TRANSPARENT);
        int sizes[]={16,20,32,44};
        for(int i=0;i<4;i++)font[i]=CreateFontW(-sizes[i],0,0,0,FW_BOLD,0,0,0,DEFAULT_CHARSET,0,0,ANTIALIASED_QUALITY,0,i?L"Consolas":L"Microsoft YaHei");
        SetTimer(win,1,15,NULL);return 0;
    }
    case WM_GETMINMAXINFO:
        ((MINMAXINFO*)lp)->ptMinTrackSize.x=640;
        ((MINMAXINFO*)lp)->ptMinTrackSize.y=450;return 0;
    case WM_SIZE:{
        int w=LOWORD(lp),h=HIWORD(lp),a=min(w,h*W/H),b=a*H/W;
        SetRect(&view,(w-a)/2,(h-b)/2,(w-a)/2+a,(h-b)/2+b);
        InvalidateRect(win,NULL,FALSE);return 0;
    }
    case WM_ERASEBKGND:return 1;
    case WM_PAINT:{
        PAINTSTRUCT ps;HDC screen=BeginPaint(win,&ps);
        int saved=SaveDC(screen);
        ExcludeClipRect(screen,view.left,view.top,view.right,view.bottom);
        FillRect(screen,&ps.rcPaint,GetStockObject(BLACK_BRUSH));
        RestoreDC(screen,saved);
        paint();SetStretchBltMode(screen,HALFTONE);SetBrushOrgEx(screen,0,0,NULL);
        StretchBlt(screen,view.left,view.top,view.right-view.left,view.bottom-view.top,dc,0,0,W,H,SRCCOPY);
        EndPaint(win,&ps);return 0;
    }
    case WM_ACTIVATEAPP:
        if(!wp&&!ready&&!over){paused=1;InvalidateRect(win,NULL,FALSE);}
        return 0;
    case WM_KEYDOWN:
        if((lp&(1<<30))&&(wp<VK_LEFT||wp>VK_DOWN))return 0;
        input((int)wp);InvalidateRect(win,NULL,FALSE);return 0;
    case WM_LBUTTONDOWN:{
        if(IsRectEmpty(&view))return 0;
        int a=(GET_X_LPARAM(lp)-view.left)*W/(view.right-view.left);
        int b=(GET_Y_LPARAM(lp)-view.top)*H/(view.bottom-view.top);
        if(a>=440&&a<660&&b>=348&&b<394&&(ready||paused||over))input(VK_RETURN);
        if(a>=742&&a<936&&b>=345&&b<391)input('B');
        if(a>=742&&a<834&&b>=405&&b<451)input('P');
        if(a>=844&&a<936&&b>=405&&b<451)input('R');
        InvalidateRect(win,NULL,FALSE);return 0;
    }
    case WM_TIMER:{
        if(over||paused||ready)return 0;
        DWORD now=GetTickCount(),delay=bot?60:max(80,800-70*(lines/10));
        if(now-last<delay)return 0;
        last=now;
        if(bot)autoMove();
        else if(fits(shapes[piece][rot],x,y+1))y++;
        else lockPiece();
        InvalidateRect(win,NULL,FALSE);return 0;
    }
    case WM_DESTROY:
        KillTimer(win,1);SelectObject(dc,oldImage);DeleteObject(image);DeleteDC(dc);
        for(int i=0;i<4;i++)DeleteObject(font[i]);
        PostQuitMessage(0);return 0;
    }
    return DefWindowProcW(win,msg,wp,lp);
}
int WINAPI WinMain(HINSTANCE inst,HINSTANCE prev,LPSTR args,int show){
    initShapes();reset(20260117);ready=1;
    sky=LockResource(LoadResource(inst,FindResourceW(inst,MAKEINTRESOURCEW(2),RT_RCDATA)));
    if(!sky)return 1;
    WNDCLASSW wc={0};wc.hInstance=inst;wc.lpfnWndProc=events;
    wc.lpszClassName=L"BlockRushGame";wc.hCursor=LoadCursorW(NULL,IDC_ARROW);
    wc.hIcon=LoadIconW(inst,MAKEINTRESOURCEW(1));
    if(!RegisterClassW(&wc))return 2;
    RECT area;SystemParametersInfoW(SPI_GETWORKAREA,0,&area,0);
    int width=min(W,min(area.right-area.left-32,(area.bottom-area.top-64)*W/H));
    RECT rect={0,0,width,width*H/W};
    AdjustWindowRect(&rect,WS_OVERLAPPEDWINDOW,FALSE);
    int w=rect.right-rect.left,h=rect.bottom-rect.top;
    HWND win=CreateWindowW(wc.lpszClassName,L"Block Rush  v" WIDE(APP_VERSION) L"  |  方块街机",WS_OVERLAPPEDWINDOW,
        (area.right+area.left-w)/2,(area.bottom+area.top-h)/2,w,h,NULL,NULL,inst,NULL);
    if(!win)return 3;
    ShowWindow(win,show);UpdateWindow(win);
    MSG msg;while(GetMessageW(&msg,NULL,0,0)>0){TranslateMessage(&msg);DispatchMessageW(&msg);}
    return 0;
}
#ifdef STANDALONE
int _fltused=0;
void *memset(void *d,int v,size_t n){
    unsigned char *p=d;while(n--)*p++=(unsigned char)v;return d;
}
void *memcpy(void *d,const void *s,size_t n){
    unsigned char *p=d;const unsigned char *q=s;while(n--)*p++=*q++;return d;
}
void *memchr(const void *s,int v,size_t n){
    const unsigned char *p=s;while(n--){if(*p==(unsigned char)v)return (void *)p;p++;}return NULL;
}
void start(void){ExitProcess(WinMain(GetModuleHandleW(NULL),NULL,NULL,SW_SHOW));}
#endif
