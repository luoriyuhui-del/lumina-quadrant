package com.luminaquadrant.common.api;

import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.annotation.Around;
import org.aspectj.lang.annotation.Aspect;
import org.springframework.stereotype.Component;

@Aspect
@Component
public class ControllerExceptionAspect {

  private final GlobalExceptionHandler exceptionHandler;

  public ControllerExceptionAspect(GlobalExceptionHandler exceptionHandler) {
    this.exceptionHandler = exceptionHandler;
  }

  @Around("within(@org.springframework.web.bind.annotation.RestController *)")
  public Object handleControllerException(ProceedingJoinPoint joinPoint) throws Throwable {
    try {
      return joinPoint.proceed();
    } catch (Exception exception) {
      return exceptionHandler.handle(exception);
    }
  }
}
