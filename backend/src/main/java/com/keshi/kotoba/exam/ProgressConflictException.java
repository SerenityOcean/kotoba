package com.keshi.kotoba.exam;

/**
 * 存进度时后端那份已经不是这台设备接着做的那一版了（别的设备在这之后存过）。
 * 带着后端眼下这份回去，前端按题合并后再存。
 */
public class ProgressConflictException extends RuntimeException {

    private final ProgressResponse current;

    public ProgressConflictException(ProgressResponse current) {
        super("进度在别的设备上改过了");
        this.current = current;
    }

    public ProgressResponse getCurrent() {
        return current;
    }
}
