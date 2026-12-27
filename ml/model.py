"""Two small networks: one finds the cube's corners, one reads a flattened face."""
import torch
from torch import nn


def conv(i, o, k=3, stride=1, groups=1):
    return nn.Sequential(
        nn.Conv2d(i, o, k, stride, k // 2, groups=groups, bias=False), nn.BatchNorm2d(o), nn.SiLU(inplace=True)
    )


class Block(nn.Module):
    """MobileNetV2-style inverted residual."""

    def __init__(self, i, o, stride=1, expand=4, dilation=1):
        super().__init__()
        mid = i * expand
        self.body = nn.Sequential(
            conv(i, mid, 1),
            nn.Conv2d(mid, mid, 3, stride, dilation, dilation, groups=mid, bias=False),
            nn.BatchNorm2d(mid),
            nn.SiLU(inplace=True),
            nn.Conv2d(mid, o, 1, bias=False),
            nn.BatchNorm2d(o),
        )
        self.skip = stride == 1 and i == o

    def forward(self, x):
        y = self.body(x)
        return x + y if self.skip else y


def stage(i, o, n, **kw):
    return nn.Sequential(Block(i, o, stride=2, **kw), *[Block(o, o, **kw) for _ in range(n - 1)])


class CornerNet(nn.Module):
    """RGB 216x384 in (0..1); one heatmap of logits per keypoint at a quarter of that size."""

    def __init__(self, points=6):
        super().__init__()
        self.stem = conv(3, 24, stride=2)
        self.s4 = stage(24, 32, 2)
        self.s8 = stage(32, 48, 3)
        self.s16 = stage(48, 96, 4)
        self.s32 = stage(96, 160, 2)
        self.up16 = conv(160, 96, 1)
        self.up8 = conv(96, 48, 1)
        self.up4 = conv(48, 32, 1)
        self.merge16 = Block(96, 96)
        self.merge8 = Block(48, 48)
        self.head = nn.Sequential(Block(32, 32), nn.Conv2d(32, points, 1))
        nn.init.constant_(self.head[-1].bias, -4.0)  # start out predicting "nothing here"

    def forward(self, x):
        c4 = self.s4(self.stem(x - 0.5))
        c8 = self.s8(c4)
        c16 = self.s16(c8)
        c32 = self.s32(c16)

        def up(high, low):
            return nn.functional.interpolate(high, size=low.shape[-2:], mode="bilinear", align_corners=False) + low

        p16 = self.merge16(up(self.up16(c32), c16))
        p8 = self.merge8(up(self.up8(p16), c8))
        return self.head(up(self.up4(p8), c4))


class FaceNet(nn.Module):
    """A flattened 96x96 face in (0..1) to logits [stickers=9, classes=7]."""

    def __init__(self):
        super().__init__()
        self.features = nn.Sequential(
            conv(3, 24, stride=2), stage(24, 40, 2), stage(40, 64, 3), stage(64, 96, 2)
        )  # 96 -> 6x6
        self.pool = nn.AvgPool2d(2)  # 6x6 to one cell per sticker
        self.head = nn.Conv2d(96, 7, 1)

    def forward(self, x):
        y = self.head(self.pool(self.features(x - 0.5)))
        return y.flatten(2).transpose(1, 2)
