package com.keshi.kotoba;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

/** 定时任务：访问统计的明细按期清掉（stats.SiteEventRetention） */
@SpringBootApplication
@EnableScheduling
public class KotobaApplication {

	public static void main(String[] args) {
		SpringApplication.run(KotobaApplication.class, args);
	}

}
