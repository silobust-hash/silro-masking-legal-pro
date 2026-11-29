#import <Foundation/Foundation.h>
#import <AppKit/AppKit.h>
#include <sys/socket.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include <unistd.h>
#include <stdlib.h>

static BOOL isPortListening(int port) {
    int sock = socket(AF_INET, SOCK_STREAM, 0);
    if (sock < 0) return NO;

    struct sockaddr_in addr;
    memset(&addr, 0, sizeof(addr));
    addr.sin_family = AF_INET;
    addr.sin_port = htons(port);
    addr.sin_addr.s_addr = inet_addr("127.0.0.1");

    int res = connect(sock, (struct sockaddr *)&addr, sizeof(addr));
    close(sock);
    return (res == 0);
}

int main(int argc, const char * argv[]) {
    @autoreleasepool {
        int port = 3939;
        const char *envPort = getenv("LEGAL_PRO_PORT");
        if (envPort && atoi(envPort) > 0) {
            port = atoi(envPort);
        }

        NSString *urlString = [NSString stringWithFormat:@"http://localhost:%d/legal-pro", port];
        NSURL *url = [NSURL URLWithString:urlString];

        if (isPortListening(port)) {
            [[NSWorkspace sharedWorkspace] openURL:url];
            return 0;
        }

        NSFileManager *fm = [NSFileManager defaultManager];
        NSString *home = NSHomeDirectory();
        NSString *runtimeDir = [home stringByAppendingPathComponent:@".silro-masking/app"];
        NSString *docsDir = [home stringByAppendingPathComponent:@"Documents/실로마스킹"];

        NSString *targetDir = nil;
        if ([fm fileExistsAtPath:[runtimeDir stringByAppendingPathComponent:@"start-desktop.sh"]]) {
            targetDir = runtimeDir;
        } else if ([fm fileExistsAtPath:[docsDir stringByAppendingPathComponent:@"start-desktop.sh"]]) {
            targetDir = docsDir;
        }

        if (!targetDir) {
            system("osascript -e 'display alert \"실로마스킹 Legal Pro 실행 오류\" message \"실로마스킹 런타임 폴더를 찾을 수 없습니다.\"'");
            return 1;
        }

        NSString *cmd = [NSString stringWithFormat:
            @"export PATH=\"/opt/homebrew/opt/node@22/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH\"; "
             "mkdir -p \"$HOME/.silro-masking/logs\" && chmod 700 \"$HOME/.silro-masking\" \"$HOME/.silro-masking/logs\"; "
             "cd \"%@\" && NO_OPEN_BROWSER=1 NEXT_TELEMETRY_DISABLED=1 nohup ./start-desktop.sh >\"$HOME/.silro-masking/logs/desktop.log\" 2>&1 &",
            targetDir];
        system([cmd UTF8String]);

        for (int i = 0; i < 360; i++) { // 새 버전 첫 실행은 화면 프로그램을 다시 만드느라 1~3분 걸릴 수 있다
            if (isPortListening(port)) {
                [[NSWorkspace sharedWorkspace] openURL:url];
                return 0;
            }
            usleep(500000); // 0.5s
        }

        [[NSWorkspace sharedWorkspace] openURL:url];
    }
    return 0;
}
