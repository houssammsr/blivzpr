import { type SVGProps } from 'react'
import Image from 'next/image'

export default function Hunter(props: SVGProps<SVGSVGElement>) {
    return (
        <Image 
            src="/Hunter.svg"
            alt="Hunter"
            width={32}
            height={32}
            className="size-8"
        />
    )
}
