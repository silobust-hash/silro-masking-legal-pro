#import <Foundation/Foundation.h>
#import <Vision/Vision.h>
#import <PDFKit/PDFKit.h>
#import <AppKit/AppKit.h>
#import <AVFoundation/AVFoundation.h>
#import <CoreMedia/CoreMedia.h>
#import <Speech/Speech.h>

@interface TextBox : NSObject
@property (nonatomic, strong) NSString *text;
@property (nonatomic, assign) CGFloat x;
@property (nonatomic, assign) CGFloat midY;
@property (nonatomic, assign) CGFloat height;
@end

@implementation TextBox
@end

NSString* recognizeCGImageStructured(CGImageRef cgImage) {
    if (!cgImage) return @"";
    __block NSMutableArray<TextBox *> *boxes = [NSMutableArray array];
    VNRecognizeTextRequest *request = [[VNRecognizeTextRequest alloc] initWithCompletionHandler:^(VNRequest * _Nonnull req, NSError * _Nullable error) {
        if (error) return;
        for (VNRecognizedTextObservation *obs in req.results) {
            VNRecognizedText *top = [[obs topCandidates:1] firstObject];
            if (top && top.string.length > 0) {
                CGRect bb = obs.boundingBox;
                TextBox *box = [[TextBox alloc] init];
                box.text = [top.string stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
                box.x = bb.origin.x;
                // Vision origin is bottom-left; convert to top-down Y (0.0 = top, 1.0 = bottom)
                box.midY = 1.0 - (bb.origin.y + bb.size.height * 0.5);
                box.height = bb.size.height;
                if (box.text.length > 0) {
                    [boxes addObject:box];
                }
            }
        }
    }];
    request.recognitionLevel = VNRequestTextRecognitionLevelAccurate;
    request.recognitionLanguages = @[@"ko-KR", @"en-US", @"ja-JP", @"zh-Hans"];
    request.usesLanguageCorrection = YES;

    VNImageRequestHandler *handler = [[VNImageRequestHandler alloc] initWithCGImage:cgImage options:@{}];
    NSError *err = nil;
    [handler performRequests:@[request] error:&err];
    if (boxes.count == 0) return @"";

    // Sort top-to-bottom first
    [boxes sortUsingComparator:^NSComparisonResult(TextBox *a, TextBox *b) {
        if (a.midY < b.midY) return NSOrderedAscending;
        if (a.midY > b.midY) return NSOrderedDescending;
        return NSOrderedSame;
    }];

    // Group into horizontal lines where midY difference is within threshold
    NSMutableArray<NSMutableArray<TextBox *> *> *lines = [NSMutableArray array];
    for (TextBox *box in boxes) {
        NSMutableArray<TextBox *> *lastLine = [lines lastObject];
        if (!lastLine) {
            [lines addObject:[NSMutableArray arrayWithObject:box]];
        } else {
            TextBox *firstInLine = [lastLine firstObject];
            CGFloat threshold = MAX(0.014, MIN(firstInLine.height, box.height) * 0.65);
            if (fabs(box.midY - firstInLine.midY) <= threshold) {
                [lastLine addObject:box];
            } else {
                [lines addObject:[NSMutableArray arrayWithObject:box]];
            }
        }
    }

    NSMutableArray<NSString *> *outputLines = [NSMutableArray array];
    for (NSMutableArray<TextBox *> *line in lines) {
        [line sortUsingComparator:^NSComparisonResult(TextBox *a, TextBox *b) {
            if (a.x < b.x) return NSOrderedAscending;
            if (a.x > b.x) return NSOrderedDescending;
            return NSOrderedSame;
        }];
        NSMutableArray<NSString *> *parts = [NSMutableArray array];
        for (TextBox *b in line) {
            [parts addObject:b.text];
        }
        [outputLines addObject:[parts componentsJoinedByString:@"  "]];
    }

    return [outputLines componentsJoinedByString:@"\n"];
}

NSString* formatTimestamp(Float64 seconds) {
    if (isnan(seconds) || seconds < 0) seconds = 0;
    int totalSec = (int)round(seconds);
    int hrs = totalSec / 3600;
    int mins = (totalSec % 3600) / 60;
    int secs = totalSec % 60;
    if (hrs > 0) {
        return [NSString stringWithFormat:@"%02d:%02d:%02d", hrs, mins, secs];
    }
    return [NSString stringWithFormat:@"%02d:%02d", mins, secs];
}

int main(int argc, const char * argv[]) {
    @autoreleasepool {
        if (argc < 3) {
            fprintf(stderr, "Usage: silro-media-helper <image|pdf|video> <file_path>\n");
            return 1;
        }
        NSString *mode = [NSString stringWithUTF8String:argv[1]];
        NSString *filePath = [NSString stringWithUTF8String:argv[2]];
        NSURL *fileURL = [NSURL fileURLWithPath:filePath];

        if ([mode isEqualToString:@"image"]) {
            NSImage *img = [[NSImage alloc] initWithContentsOfURL:fileURL];
            if (!img) {
                fprintf(stderr, "Failed to load image: %s\n", [filePath UTF8String]);
                return 2;
            }
            CGImageRef cgImg = [img CGImageForProposedRect:NULL context:nil hints:nil];
            NSString *text = recognizeCGImageStructured(cgImg);
            printf("%s\n", [text UTF8String]);
            return 0;
        }

        if ([mode isEqualToString:@"pdf"]) {
            PDFDocument *doc = [[PDFDocument alloc] initWithURL:fileURL];
            if (!doc) {
                fprintf(stderr, "Failed to load PDF: %s\n", [filePath UTF8String]);
                return 2;
            }
            NSMutableArray<NSString *> *pageTexts = [NSMutableArray array];
            NSInteger pageCount = MIN(doc.pageCount, 80);
            for (NSInteger i = 0; i < pageCount; i++) {
                PDFPage *page = [doc pageAtIndex:i];
                NSString *directText = [[page.string stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]] copy];
                if (directText.length >= 40) {
                    [pageTexts addObject:[NSString stringWithFormat:@"### 페이지 %ld\n\n%@", (long)(i + 1), directText]];
                } else {
                    NSRect bounds = [page boundsForBox:kPDFDisplayBoxMediaBox];
                    CGFloat scale = 2.0;
                    NSSize size = NSMakeSize(MAX(bounds.size.width * scale, 1200), MAX(bounds.size.height * scale, 1600));
                    NSImage *pageImg = [page thumbnailOfSize:size forBox:kPDFDisplayBoxMediaBox];
                    CGImageRef cgImg = [pageImg CGImageForProposedRect:NULL context:nil hints:nil];
                    NSString *ocrText = recognizeCGImageStructured(cgImg);
                    if (ocrText.length > 0) {
                        [pageTexts addObject:[NSString stringWithFormat:@"### 페이지 %ld (스캔 OCR)\n\n%@", (long)(i + 1), ocrText]];
                    } else if (directText.length > 0) {
                        [pageTexts addObject:[NSString stringWithFormat:@"### 페이지 %ld\n\n%@", (long)(i + 1), directText]];
                    }
                }
            }
            printf("%s\n", [[pageTexts componentsJoinedByString:@"\n\n"] UTF8String]);
            return 0;
        }

        if ([mode isEqualToString:@"video"]) {
            AVURLAsset *asset = [AVURLAsset URLAssetWithURL:fileURL options:nil];
            Float64 duration = CMTimeGetSeconds(asset.duration);
            if (isnan(duration) || duration <= 0) {
                duration = 0;
            }

            NSMutableArray<NSString *> *sections = [NSMutableArray array];
            [sections addObject:[NSString stringWithFormat:@"- **영상 길이**: %@ (%.1f초)", formatTimestamp(duration), duration]];

            if (duration > 0) {
                AVAssetImageGenerator *gen = [[AVAssetImageGenerator alloc] initWithAsset:asset];
                gen.appliesPreferredTrackTransform = YES;
                gen.requestedTimeToleranceBefore = CMTimeMakeWithSeconds(0.5, 600);
                gen.requestedTimeToleranceAfter = CMTimeMakeWithSeconds(0.5, 600);

                int sampleCount = (int)MIN(15, MAX(3, floor(duration / 3.0) + 1));
                Float64 step = duration / (Float64)sampleCount;
                NSString *prevText = @"";
                NSMutableArray<NSString *> *frameBlocks = [NSMutableArray array];

                for (int i = 0; i < sampleCount; i++) {
                    Float64 t = MIN(duration - 0.1, MAX(0.0, i * step + (step * 0.3)));
                    CMTime cmTime = CMTimeMakeWithSeconds(t, 600);
                    NSError *err = nil;
                    CGImageRef cgImg = [gen copyCGImageAtTime:cmTime actualTime:NULL error:&err];
                    if (cgImg) {
                        NSString *ocrText = [recognizeCGImageStructured(cgImg) stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
                        CGImageRelease(cgImg);
                        if (ocrText.length > 0 && ![ocrText isEqualToString:prevText]) {
                            [frameBlocks addObject:[NSString stringWithFormat:@"#### [%@] 화면 텍스트\n\n%@", formatTimestamp(t), ocrText]];
                            prevText = ocrText;
                        }
                    }
                }

                if (frameBlocks.count > 0) {
                    [sections addObject:@"\n### 영상 프레임 화면 텍스트 (OCR)\n"];
                    [sections addObject:[frameBlocks componentsJoinedByString:@"\n\n"]];
                }
            }

            printf("%s\n", [[sections componentsJoinedByString:@"\n"] UTF8String]);
            return 0;
        }
    }
    return 1;
}
