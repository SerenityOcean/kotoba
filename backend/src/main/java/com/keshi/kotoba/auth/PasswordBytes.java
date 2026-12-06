package com.keshi.kotoba.auth;

import jakarta.validation.Constraint;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import jakarta.validation.Payload;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import java.nio.charset.StandardCharsets;

/**
 * 密码按 UTF-8 不超过 72 个字节。@Size 数的是字符：30 个汉字只有 30 个字符，却有 90 个字节，
 * 过了 @Size 之后 BCryptPasswordEncoder.encode 会抛一句英文的 IllegalArgumentException，
 * 用户看到的就是「password cannot be more than 72 bytes」。在这一层先拦下来，换成中文。
 * null 不归这里管（交给 @NotBlank 或者「可以不填」的规矩）。
 */
@Target({ElementType.FIELD, ElementType.PARAMETER, ElementType.RECORD_COMPONENT})
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = PasswordBytes.Validator.class)
public @interface PasswordBytes {

    String message() default PasswordRules.BYTES_MESSAGE;

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};

    class Validator implements ConstraintValidator<PasswordBytes, String> {
        @Override
        public boolean isValid(String value, ConstraintValidatorContext context) {
            return value == null || value.getBytes(StandardCharsets.UTF_8).length <= PasswordRules.MAX;
        }
    }
}
